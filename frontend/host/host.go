package main

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Host is what a browser cannot do itself. Everything else the page does over
// the websocket, so the same bundle runs outside this window.
type Host struct {
	ctx context.Context
}

func newHost() *Host { return &Host{} }

func (h *Host) startup(ctx context.Context) {
	h.ctx = ctx
	go h.watchPalette()
}

// Palette answers with the current roles, for a page that subscribed after the
// window had already repainted.
func (h *Host) Palette() any { return readPalette() }

// DesktopTheme answers with the current Ryoku desktop theme descriptor.
func (h *Host) DesktopTheme() DesktopTheme { return readDesktopTheme() }

// OpenStyleSettings hands off to Ryoku Settings › Style when available.
func (h *Host) OpenStyleSettings() error {
	path, err := exec.LookPath("ryoku-shell")
	if err != nil {
		return errors.New("ryoku settings is not installed on this system")
	}
	cmd := exec.Command(path, "hub", "open", "style")
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() {
		_ = cmd.Wait()
	}()
	return nil
}

func (h *Host) Daemon() (Endpoint, error) { return readEndpoint() }

func (h *Host) PickFile(label string) (string, error) {
	if label == "" {
		label = "Choose a file"
	}
	return runtime.OpenFileDialog(h.ctx, runtime.OpenDialogOptions{Title: label})
}

func (h *Host) PickFolder(label string) (string, error) {
	if label == "" {
		label = "Choose a folder"
	}
	return runtime.OpenDirectoryDialog(h.ctx, runtime.OpenDialogOptions{Title: label})
}

func (h *Host) OpenUrl(url string) error {
	if url == "" {
		return errors.New("no url")
	}
	runtime.BrowserOpenURL(h.ctx, url)
	return nil
}

// StartDaemon starts hikarid. Inside an AppImage the stable copy AppRun keeps
// under the data dir wins: the mount beside the window goes away when the
// window closes, and a daemon started from it dies with it. A build tree keeps
// the daemon beside the window, so that copy wins there: it is the one this
// frontend was built against. Otherwise the user service, then whatever is on
// PATH.
func (h *Host) StartDaemon() error {
	if os.Getenv("APPIMAGE") != "" {
		if bin, dir, ok := runtimeDaemon(); ok {
			return spawnRuntime(bin, dir)
		}
	}
	if self, err := os.Executable(); err == nil {
		sibling := filepath.Join(filepath.Dir(self), "hikarid")
		if info, statErr := os.Stat(sibling); statErr == nil && !info.IsDir() {
			return spawn(sibling)
		}
	}
	if err := exec.Command("systemctl", "--user", "start", "hikarid").Run(); err == nil {
		return nil
	}
	path, err := exec.LookPath("hikarid")
	if err != nil {
		return errors.New("hikarid is not installed and the user service could not start it")
	}
	return spawn(path)
}

// runtimeDaemon locates the payload copy AppRun refreshes on every launch. It
// mirrors AppRun's path: $XDG_DATA_HOME/hikari/runtime, with the daemon under
// usr/bin and its payload under usr/share/hikari.
func runtimeDaemon() (bin, dir string, ok bool) {
	base := os.Getenv("XDG_DATA_HOME")
	if base == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", "", false
		}
		base = filepath.Join(home, ".local", "share")
	}
	dir = filepath.Join(base, "hikari", "runtime")
	bin = filepath.Join(dir, "usr", "bin", "hikarid")
	info, err := os.Stat(bin)
	if err != nil || info.IsDir() || info.Mode()&0o111 == 0 {
		return "", "", false
	}
	return bin, dir, true
}

// pendingLink is the nxm:// link the desktop handed to this window, if any.
func pendingLink() string {
	return linkIn(os.Args[1:])
}

func linkIn(args []string) string {
	for _, arg := range args {
		if strings.HasPrefix(arg, "nxm://") {
			return arg
		}
	}
	return ""
}

func spawn(path string) error {
	cmd := exec.Command(path)
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}

// spawnRuntime starts the stable AppImage copy with its payload dir pointed at
// the copy, not at the window's mount: the daemon loads the mod filegraph
// extension and the bundled store engines relative to HIKARI_APPIMAGE_DIR.
func spawnRuntime(bin, dir string) error {
	cmd := exec.Command(bin)
	cmd.Env = append(os.Environ(), "HIKARI_APPIMAGE_DIR="+dir)
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
