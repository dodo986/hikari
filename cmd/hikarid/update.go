package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"hikari/internal/api"
	"hikari/internal/archive"
	"hikari/internal/config"
	"hikari/internal/update"
)

var updateBusy atomic.Bool

func (d *daemon) updateChecker() *update.Checker {
	c := update.New(os.Getenv("HIKARI_UPDATE_REPO"))
	if base := os.Getenv("HIKARI_UPDATE_API"); base != "" {
		c.Base = base
	}
	if base := os.Getenv("HIKARI_UPDATE_CODELOAD"); base != "" {
		c.Codeload = base
	}
	if branch := os.Getenv("HIKARI_UPDATE_BRANCH"); branch != "" {
		c.Branch = branch
	}
	return c
}

func appImagePath() string {
	for _, key := range []string{"HIKARI_APPIMAGE", "APPIMAGE"} {
		if p := os.Getenv(key); p != "" {
			return p
		}
	}
	return ""
}

// updateInfo is what a client is shown. An AppImage is offered the release whose
// file would replace it; every other install keeps following the branch.
func (d *daemon) updateInfo(ctx context.Context) (update.Info, error) {
	if appImagePath() == "" {
		return d.updateChecker().Check(ctx, d.version, d.commit)
	}
	_, info, err := d.appImageUpdate(ctx)
	return info, err
}

// appImageUpdate looks for the release that replaces the running AppImage. The
// check and the apply share it, so an apply installs the file the check offered.
func (d *daemon) appImageUpdate(ctx context.Context) (*update.Install, update.Info, error) {
	info := update.Info{Current: d.version, Commit: d.commit}
	install, err := d.updateChecker().FindInstaller(ctx, d.version, update.ArchName(runtime.GOARCH))
	if err != nil {
		return nil, info, err
	}
	if install == nil {
		return nil, info, nil
	}
	info.Latest = install.Version
	info.Version = install.Version
	info.Available = true
	info.URL = install.URL
	info.Notes = install.Notes
	return install, info, nil
}

func (d *daemon) registerUpdate(srv *api.Server) {
	srv.Register("app.update.check", func(c context.Context, params json.RawMessage) (any, error) {
		info, err := d.updateInfo(c)
		if err != nil {
			return nil, api.Errorf(api.CodeNotAvailable, "%s", err)
		}
		return info, nil
	})
	srv.Register("app.update.apply", func(c context.Context, params json.RawMessage) (any, error) {
		if len(d.demo) > 0 {
			return nil, api.Errorf(api.CodeUnsupported, "demo mode does not update")
		}
		if !updateBusy.CompareAndSwap(false, true) {
			return nil, api.Errorf(api.CodeBusy, "an update is already running")
		}
		go d.applyUpdate(srv)
		return map[string]any{"state": "updating"}, nil
	})
}

func (d *daemon) applyUpdate(srv *api.Server) {
	publish := func(phase string, percent *float64, msg string) {
		ev := map[string]any{"phase": phase}
		if percent != nil {
			ev["percent"] = *percent
		}
		if msg != "" {
			ev["error"] = msg
		}
		srv.Publish("update.progress", ev)
	}
	fail := func(err error) {
		d.log.Error("update failed", "err", err)
		publish("error", nil, err.Error())
		updateBusy.Store(false)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	defer cancel()
	publish("checking", nil, "")
	if target := appImagePath(); target != "" {
		d.applyAppImage(ctx, target, publish, fail)
		return
	}
	info, err := d.updateChecker().Check(ctx, d.version, d.commit)
	if err != nil {
		fail(err)
		return
	}
	if !info.Available {
		fail(fmt.Errorf("already up to date"))
		return
	}
	goTool, err := exec.LookPath("go")
	if err != nil {
		fail(fmt.Errorf("updating from source needs the Go toolchain; install go and try again"))
		return
	}
	if err := writable(binDir()); err != nil {
		fail(fmt.Errorf("this install is not writable (%s); update it through your package manager", binDir()))
		return
	}
	d.sweepUpdateStages()
	stage, err := os.MkdirTemp(d.paths.DataDir, "update-*")
	if err != nil {
		fail(err)
		return
	}
	publish("downloading", nil, "")
	archivePath, sum, err := d.updateChecker().Source(ctx, info, stage, func(done int64) {
		publish("downloading", nil, "")
	})
	if err != nil {
		fail(err)
		return
	}
	d.log.Info("update source fetched", "commit", info.Latest, "sha256", sum)
	tree := filepath.Join(stage, "tree")
	if err := os.MkdirAll(tree, 0o755); err != nil {
		fail(err)
		return
	}
	if err := archive.ExtractTgz(archivePath, tree); err != nil {
		fail(err)
		return
	}
	src, err := singleDir(tree)
	if err != nil {
		fail(err)
		return
	}
	root := filepath.Join(stage, "out")
	if err := os.MkdirAll(root, 0o755); err != nil {
		fail(err)
		return
	}
	publish("installing", nil, "")
	built, err := d.buildFromSource(ctx, goTool, src, root, info, publish)
	if err != nil {
		fail(err)
		return
	}
	updater := filepath.Join(binDir(), "hikari-update")
	if staged := filepath.Join(root, "hikari-update"); fileExists(staged) {
		if err := installExecutable(staged, updater); err != nil {
			fail(err)
			return
		}
	}
	if !fileExists(updater) {
		fail(fmt.Errorf("the source tree has no scripts/hikari-update"))
		return
	}
	publish("installing", nil, "")
	logFile, _ := os.OpenFile(filepath.Join(d.paths.DataDir, "update.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	var cmd *exec.Cmd
	if _, err := exec.LookPath("systemd-run"); err == nil {
		args := []string{"--user", "--unit=hikari-update", "--collect",
			"--setenv=HIKARI_UPDATE_FROM=" + d.version,
			"--setenv=HIKARI_UPDATE_COMMIT=" + info.Latest,
			"--setenv=HIKARI_INSTALL_DIR=" + binDir(),
			"--setenv=HIKARI_UPDATE_LOG=" + filepath.Join(d.paths.DataDir, "update.log")}
		for _, k := range []string{"WAYLAND_DISPLAY", "DISPLAY", "XDG_CURRENT_DESKTOP", "QT_QPA_PLATFORM", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"} {
			if v := os.Getenv(k); v != "" {
				args = append(args, "--setenv="+k+"="+v)
			}
		}
		args = append(args, updater, root, built)
		cmd = exec.Command("systemd-run", args...)
	} else {
		cmd = exec.Command(updater, root, built)
		cmd.Env = append(os.Environ(), "HIKARI_UPDATE_FROM="+d.version,
			"HIKARI_UPDATE_COMMIT="+info.Latest, "HIKARI_INSTALL_DIR="+binDir())
		cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	}
	if logFile != nil {
		cmd.Stdout = logFile
		cmd.Stderr = logFile
	}
	if err := cmd.Start(); err != nil {
		fail(err)
		return
	}
	d.log.Info("update handed to the updater", "commit", info.Latest, "version", built, "pid", cmd.Process.Pid)
	go func() {
		time.Sleep(700 * time.Millisecond)
		_ = os.Remove(config.SocketPath())
		os.Exit(0)
	}()
}

// applyAppImage does what Valen's desktop copy does: it takes the released
// AppImage, proves it with the release's own sha256, writes it beside the running
// file and moves it over that file in one rename. Nothing is compiled, so the Go
// toolchain is not needed to update an AppImage.
func (d *daemon) applyAppImage(ctx context.Context, target string, publish func(string, *float64, string), fail func(error)) {
	install, _, err := d.appImageUpdate(ctx)
	if err != nil {
		fail(err)
		return
	}
	if install == nil {
		fail(fmt.Errorf("already up to date"))
		return
	}
	if err := d.replaceAppImage(ctx, install, target, publish); err != nil {
		fail(err)
		return
	}
	d.log.Info("AppImage replaced", "version", install.Version, "path", target)
	d.restartAppImage(target)
}

// replaceAppImage downloads the release's AppImage, checks it and moves it over
// the file this copy runs from. The new file is written in the same folder under
// the ".update" name, so the move is a rename on one file system: the AppImage's
// own name always holds a whole file, the old one or the new one.
func (d *daemon) replaceAppImage(ctx context.Context, install *update.Install, target string, publish func(string, *float64, string)) error {
	target, err := resolveAppImage(target)
	if err != nil {
		return err
	}
	dir := filepath.Dir(target)
	if err := writable(dir); err != nil {
		return fmt.Errorf("Hikari cannot write to %s, so it cannot replace itself there", dir)
	}
	sha, err := d.updateChecker().Checksum(ctx, install.Sum)
	if err != nil {
		return err
	}
	next := filepath.Join(dir, "."+filepath.Base(target)+".update")
	var last float64
	publish("downloading", percent(0), "")
	err = d.updateChecker().Download(ctx, install.File, sha, next, func(done int64) {
		if install.File.Size <= 0 {
			return
		}
		pct := float64(done) * 100 / float64(install.File.Size)
		if pct-last < 1 {
			return
		}
		last = pct
		publish("downloading", percent(pct), "")
	})
	if err != nil {
		os.Remove(next)
		os.Remove(next + ".part")
		return err
	}
	if err := os.Chmod(next, 0o755); err != nil {
		os.Remove(next)
		return err
	}
	publish("installing", nil, "")
	if err := os.Rename(next, target); err != nil {
		os.Remove(next)
		return fmt.Errorf("moving the new AppImage over %s failed: %w", target, err)
	}
	d.pruneLegacyPayload()
	return nil
}

// resolveAppImage follows a launcher's symlink and refuses anything that is not a
// regular file this copy can put a new version in place of.
func resolveAppImage(path string) (string, error) {
	if path == "" {
		return "", fmt.Errorf("Hikari could not find its AppImage")
	}
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		return "", fmt.Errorf("Hikari could not find its AppImage at %s", path)
	}
	st, err := os.Stat(resolved)
	if err != nil || !st.Mode().IsRegular() {
		return "", fmt.Errorf("%s is not a file Hikari can replace", resolved)
	}
	return resolved, nil
}

func percent(v float64) *float64 { return &v }

// Copies before 0.9.2 kept the build they had updated themselves to in this
// folder and AppRun ran that instead of the image. The update could never fill it
// in completely (it carried no hikari-ui), and a half-written one stopped the
// AppImage from starting; the image now replaces its own file, so a leftover is
// removed on startup and after a successful swap.
func (d *daemon) pruneLegacyPayload() {
	dir := d.appPayloadDir()
	if _, err := os.Stat(dir); err != nil {
		return
	}
	if err := os.RemoveAll(dir); err != nil {
		d.log.Warn("could not remove the old AppImage payload", "path", dir, "err", err)
		return
	}
	d.log.Info("removed the old AppImage payload", "path", dir)
}

// appPayloadDir is where an AppImage kept the build it updated itself to before
// it replaced its own file.
func (d *daemon) appPayloadDir() string {
	if dir := os.Getenv("HIKARI_APP_PAYLOAD"); dir != "" {
		return dir
	}
	return filepath.Join(filepath.Dir(d.paths.DataDir), "hikari", "app")
}

// buildInto compiles both binaries from the fetched tree into dir and reports the
// version that tree carries.
func (d *daemon) buildInto(ctx context.Context, goTool, src, dir string, info update.Info) (string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	for _, name := range []string{"hikarid", "hikari"} {
		out := filepath.Join(dir, name)
		args := []string{"build", "-trimpath", "-buildvcs=false",
			"-ldflags", "-s -w -X main.commit=" + info.Sha,
			"-o", out, "./cmd/" + name}
		cmd := exec.CommandContext(ctx, goTool, args...)
		cmd.Dir = src
		cmd.Env = append(os.Environ(), "GOFLAGS=-mod=mod", "CGO_ENABLED=0")
		var stderr strings.Builder
		cmd.Stderr = &stderr
		if err := cmd.Run(); err != nil {
			return "", fmt.Errorf("building %s from %s failed: %s", name, info.Latest, lastNonEmpty(stderr.String()))
		}
		if err := os.Chmod(out, 0o755); err != nil {
			return "", err
		}
	}
	return sourceVersion(filepath.Join(src, "cmd", "hikarid", "main.go"))
}

// buildFromSource turns a fetched tree into the layout the installer expects and
// returns the version the new daemon reports.
func (d *daemon) buildFromSource(ctx context.Context, goTool, src, root string, info update.Info, publish func(string, *float64, string)) (string, error) {
	if _, err := d.buildInto(ctx, goTool, src, filepath.Join(root, "bin"), info); err != nil {
		return "", err
	}
	for _, name := range []string{"hikarid", "hikari"} {
		if err := os.Rename(filepath.Join(root, "bin", name), filepath.Join(root, name)); err != nil {
			return "", err
		}
	}
	for _, item := range []struct{ from, to string }{
		{filepath.Join(src, "scripts", "hikari-app"), filepath.Join(root, "hikari-app")},
		{filepath.Join(src, "scripts", "hikari-update"), filepath.Join(root, "hikari-update")},
		{filepath.Join(src, "packaging", "hikari.desktop"), filepath.Join(root, "hikari.desktop")},
		{filepath.Join(src, "packaging", "hikari.svg"), filepath.Join(root, "hikari.svg")},
	} {
		if !fileExists(item.from) {
			return "", fmt.Errorf("the source tree is missing %s", filepath.Base(item.from))
		}
		content, err := os.ReadFile(item.from)
		if err != nil {
			return "", err
		}
		mode := os.FileMode(0o644)
		if strings.HasPrefix(item.to, filepath.Join(root, "hikari-")) {
			mode = 0o755
		}
		if err := os.WriteFile(item.to, content, mode); err != nil {
			return "", err
		}
	}
	version, err := sourceVersion(filepath.Join(src, "cmd", "hikarid", "main.go"))
	if err != nil {
		return "", err
	}
	if !update.VersionAtLeast(version, d.version) {
		return "", fmt.Errorf("%s holds %s and this build is already %s; nothing to install", info.Latest, version, d.version)
	}
	return version, nil
}

func sourceVersion(path string) (string, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	m := regexp.MustCompile(`(?m)^\s*(?:var\s+)?version\s*=\s*"([^"]+)"`).FindSubmatch(raw)
	if len(m) != 2 {
		return "", fmt.Errorf("cannot read the version of the fetched source")
	}
	return string(m[1]), nil
}

func lastNonEmpty(text string) string {
	lines := strings.Split(strings.TrimSpace(text), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		if strings.TrimSpace(lines[i]) != "" {
			return strings.TrimSpace(lines[i])
		}
	}
	return "no output"
}

func (d *daemon) sweepUpdateStages() {
	entries, err := os.ReadDir(d.paths.DataDir)
	if err != nil {
		return
	}
	for _, entry := range entries {
		if strings.HasPrefix(entry.Name(), "update-") && entry.IsDir() {
			_ = os.RemoveAll(filepath.Join(d.paths.DataDir, entry.Name()))
		}
	}
}

func (d *daemon) restartAppImage(appImage string) {
	// The window follows the daemon: it shows the offline screen while the
	// socket is gone and reconnects to the restarted one.
	script := `sleep 0.5
i=0
while [ -S "$1" ] && [ "$i" -lt 100 ]; do sleep 0.1; i=$((i+1)); done
systemctl --user stop hikarid-appimage >/dev/null 2>&1 || true
rm -f "$1"
exec "$2"`
	argv := []string{"/bin/sh", "-c", script, "sh", config.SocketPath(), appImage}
	var cmd *exec.Cmd
	if _, err := exec.LookPath("systemd-run"); err == nil {
		args := []string{"--user", "--unit=hikari-update", "--collect"}
		for _, k := range []string{"WAYLAND_DISPLAY", "DISPLAY", "XDG_CURRENT_DESKTOP", "QT_QPA_PLATFORM", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"} {
			if v := os.Getenv(k); v != "" {
				args = append(args, "--setenv="+k+"="+v)
			}
		}
		args = append(args, argv...)
		cmd = exec.Command("systemd-run", args...)
	} else {
		cmd = exec.Command(argv[0], argv[1:]...)
		cmd.Env = appImageRestartEnv(os.Environ())
		cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	}
	logFile, _ := os.OpenFile(filepath.Join(d.paths.DataDir, "update.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if logFile != nil {
		cmd.Stdout = logFile
		cmd.Stderr = logFile
	}
	if err := cmd.Start(); err != nil {
		d.log.Error("could not schedule the AppImage restart", "err", err)
		updateBusy.Store(false)
		return
	}
	go func() {
		time.Sleep(700 * time.Millisecond)
		_ = os.Remove(config.SocketPath())
		os.Exit(0)
	}()
}

func installExecutable(src, dst string) error {
	body, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	tmp := dst + ".new"
	if err := os.WriteFile(tmp, body, 0o755); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}

// appImageRestartEnv drops the mount variables of the copy that is closing. The
// new image mounts itself, and a stale APPIMAGE/APPDIR would point the process it
// starts at a folder that goes away with this one.
func appImageRestartEnv(env []string) []string {
	stale := map[string]bool{
		"APPIMAGE": true, "APPDIR": true, "ARGV0": true, "OWD": true,
		"HIKARI_APPIMAGE": true, "HIKARI_APPIMAGE_DIR": true,
	}
	out := make([]string, 0, len(env))
	for _, kv := range env {
		key, _, _ := strings.Cut(kv, "=")
		if stale[key] {
			continue
		}
		out = append(out, kv)
	}
	return out
}

func writable(dir string) error {
	f, err := os.CreateTemp(dir, ".update-probe-*")
	if err != nil {
		return err
	}
	name := f.Name()
	f.Close()
	return os.Remove(name)
}

func binDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return filepath.Dir(exe)
}

func singleDir(dir string) (string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	var found string
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		if found != "" {
			return "", fmt.Errorf("the source archive has more than one top-level directory")
		}
		found = filepath.Join(dir, entry.Name())
	}
	if found == "" {
		return "", fmt.Errorf("the source archive is empty")
	}
	return found, nil
}

func fileExists(p string) bool {
	st, err := os.Stat(p)
	return err == nil && !st.IsDir()
}
