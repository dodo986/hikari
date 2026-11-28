package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func sha256Hex(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

// releaseServer stands in for GitHub Releases: one release carrying one AppImage
// and the .sha256 beside it, which is what build-appimage.sh publishes.
func releaseServer(t *testing.T, version string, file []byte, digest string) *httptest.Server {
	t.Helper()
	name := "hikari-v" + version + "-x86_64.AppImage"
	var base string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasPrefix(r.URL.Path, "/repos/dodo986/hikari/releases"):
			if got := r.URL.Query().Get("per_page"); got != "30" {
				t.Errorf("asked for %q per page", got)
			}
			json.NewEncoder(w).Encode([]map[string]any{{
				"tag_name": "v" + version,
				"body":     "the notes",
				"html_url": "https://example.test/releases/v" + version,
				"draft":    false,
				"assets": []map[string]any{
					{"name": name, "size": len(file), "browser_download_url": base + "/dl/" + name},
					{"name": name + ".sha256", "size": 90, "browser_download_url": base + "/dl/" + name + ".sha256"},
				},
			}})
		case strings.HasSuffix(r.URL.Path, ".sha256"):
			io.WriteString(w, digest+"  "+name+"\n")
		case strings.HasPrefix(r.URL.Path, "/dl/"):
			w.Write(file)
		default:
			http.NotFound(w, r)
		}
	}))
	base = server.URL
	return server
}

func TestAppPayloadDirSitsBesideTheDataDir(t *testing.T) {
	t.Setenv("HIKARI_APP_PAYLOAD", "")
	d := &daemon{}
	d.paths.DataDir = "/home/someone/.local/share/hikari"
	if got := d.appPayloadDir(); got != "/home/someone/.local/share/hikari/app" {
		t.Fatalf("payload dir = %q", got)
	}
}

func TestAppPayloadDirHonoursTheOverride(t *testing.T) {
	t.Setenv("HIKARI_APP_PAYLOAD", "/tmp/payload")
	d := &daemon{}
	if got := d.appPayloadDir(); got != "/tmp/payload" {
		t.Fatalf("payload dir = %q", got)
	}
}

// An AppImage is offered the release's own AppImage, not the branch's commits: the
// check no longer asks the commits API at all.
func TestAppImageUpdateIsOfferedFromTheRelease(t *testing.T) {
	body := []byte("the new AppImage")
	server := releaseServer(t, "0.9.1", body, sha256Hex(body))
	defer server.Close()
	appImage := filepath.Join(t.TempDir(), "hikari-v0.9.0-x86_64.AppImage")
	if err := os.WriteFile(appImage, []byte("old"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HIKARI_APPIMAGE", appImage)
	t.Setenv("HIKARI_UPDATE_API", server.URL)

	d := &daemon{log: discardLogger()}
	d.version = "0.9.0"
	info, err := d.updateInfo(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !info.Available {
		t.Fatal("a newer release carrying an AppImage should be offered")
	}
	if info.Version != "0.9.1" || info.Latest != "0.9.1" {
		t.Fatalf("version = %q latest = %q", info.Version, info.Latest)
	}
	if info.Current != "0.9.0" {
		t.Fatalf("current = %q", info.Current)
	}
	if info.Notes != "the notes" {
		t.Fatalf("notes = %q", info.Notes)
	}
	if !strings.Contains(info.URL, "v0.9.1") {
		t.Fatalf("url = %q", info.URL)
	}
}

func TestAppImageUpdateIsQuietOnTheSameVersion(t *testing.T) {
	body := []byte("same version")
	server := releaseServer(t, "0.9.0", body, sha256Hex(body))
	defer server.Close()
	t.Setenv("HIKARI_APPIMAGE", filepath.Join(t.TempDir(), "hikari-v0.9.0-x86_64.AppImage"))
	t.Setenv("HIKARI_UPDATE_API", server.URL)

	d := &daemon{log: discardLogger()}
	d.version = "0.9.0"
	info, err := d.updateInfo(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if info.Available {
		t.Fatalf("the version that is running must not look like an update: %+v", info)
	}

	install, _, err := d.appImageUpdate(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if install != nil {
		t.Fatalf("picked %s, want nothing", install.Version)
	}
}

// The swap is the part that makes the running AppImage the new version: the file
// is replaced whole, executable, and nothing is left beside it.
func TestReplaceAppImageSwapsTheFile(t *testing.T) {
	newBody := []byte("#!/bin/sh\necho 0.9.1\n")
	server := releaseServer(t, "0.9.1", newBody, sha256Hex(newBody))
	defer server.Close()

	dir := t.TempDir()
	target := filepath.Join(dir, "hikari-v0.9.0-x86_64.AppImage")
	if err := os.WriteFile(target, []byte("the old AppImage"), 0o755); err != nil {
		t.Fatal(err)
	}
	payload := filepath.Join(dir, "payload")
	if err := os.MkdirAll(filepath.Join(payload, "usr", "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HIKARI_APP_PAYLOAD", payload)
	t.Setenv("HIKARI_APPIMAGE", target)
	t.Setenv("HIKARI_UPDATE_API", server.URL)

	d := &daemon{log: discardLogger()}
	d.version = "0.9.0"
	install, _, err := d.appImageUpdate(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if install == nil {
		t.Fatal("no install offered")
	}

	var phases []string
	publish := func(phase string, percent *float64, msg string) {
		phases = append(phases, phase)
	}
	if err := d.replaceAppImage(context.Background(), install, target, publish); err != nil {
		t.Fatal(err)
	}

	got, err := os.ReadFile(target)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(newBody) {
		t.Fatalf("the AppImage still holds %q", got)
	}
	st, err := os.Stat(target)
	if err != nil {
		t.Fatal(err)
	}
	if st.Mode().Perm() != 0o755 {
		t.Fatalf("mode = %v, want 0755", st.Mode().Perm())
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if strings.Contains(entry.Name(), "update") {
			t.Fatalf("left %s beside the AppImage", entry.Name())
		}
	}
	if _, err := os.Stat(payload); !os.IsNotExist(err) {
		t.Fatalf("the old payload is still there (stat err = %v)", err)
	}
	if !strings.Contains(strings.Join(phases, ","), "downloading") ||
		!strings.Contains(strings.Join(phases, ","), "installing") {
		t.Fatalf("phases = %v", phases)
	}
}

// A file that does not match the release's sha256 is never put in place of the
// running AppImage.
func TestReplaceAppImageKeepsTheOldFileWhenTheChecksumIsWrong(t *testing.T) {
	newBody := []byte("a file that does not match its checksum")
	server := releaseServer(t, "0.9.1", newBody, strings.Repeat("0", 64))
	defer server.Close()

	dir := t.TempDir()
	target := filepath.Join(dir, "hikari-v0.9.0-x86_64.AppImage")
	if err := os.WriteFile(target, []byte("the old AppImage"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HIKARI_APP_PAYLOAD", filepath.Join(dir, "payload"))
	t.Setenv("HIKARI_UPDATE_API", server.URL)

	d := &daemon{log: discardLogger()}
	d.version = "0.9.0"
	install, _, err := d.appImageUpdate(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if install == nil {
		t.Fatal("no install offered")
	}
	err = d.replaceAppImage(context.Background(), install, target, func(string, *float64, string) {})
	if err == nil {
		t.Fatal("a bad checksum must fail the update")
	}
	got, err := os.ReadFile(target)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "the old AppImage" {
		t.Fatalf("the running AppImage was replaced anyway: %q", got)
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if strings.Contains(entry.Name(), "update") {
			t.Fatalf("left %s behind", entry.Name())
		}
	}
}

func TestResolveAppImageFollowsASymlink(t *testing.T) {
	dir := t.TempDir()
	real := filepath.Join(dir, "hikari-v0.9.0-x86_64.AppImage")
	if err := os.WriteFile(real, []byte("image"), 0o755); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(dir, "hikari.AppImage")
	if err := os.Symlink(real, link); err != nil {
		t.Fatal(err)
	}
	if got, err := resolveAppImage(link); err != nil || got != real {
		t.Fatalf("resolve(%s) = %q, %v", link, got, err)
	}
	if _, err := resolveAppImage(filepath.Join(dir, "missing.AppImage")); err == nil {
		t.Fatal("a missing file must be refused")
	}
	if _, err := resolveAppImage(dir); err == nil {
		t.Fatal("a folder must be refused")
	}
}

// The new image mounts itself: the variables naming the old mount have to go, or
// the process it starts points at a folder that is about to disappear.
func TestAppImageRestartEnvDropsTheOldMount(t *testing.T) {
	got := appImageRestartEnv([]string{
		"APPIMAGE=/tmp/.mount_hikari/hikari.AppImage",
		"APPDIR=/tmp/.mount_hikari",
		"ARGV0=hikari",
		"OWD=/home/someone",
		"HIKARI_APPIMAGE=/tmp/.mount_hikari/hikari.AppImage",
		"HIKARI_APPIMAGE_DIR=/tmp/.mount_hikari",
		"DISPLAY=:0",
		"PATH=/usr/bin",
	})
	want := []string{"DISPLAY=:0", "PATH=/usr/bin"}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("env = %v, want %v", got, want)
	}
}

// A leftover payload from the pre-0.9.2 updater must go. A partial one (no
// hikari-ui) used to shadow the image through AppRun and stop it from starting.
func TestPruneLegacyPayloadRemovesALeftoverBuild(t *testing.T) {
	dir := t.TempDir()
	payload := filepath.Join(dir, "app")
	if err := os.MkdirAll(filepath.Join(payload, "usr", "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(payload, "usr", "bin", "hikarid"), []byte("old"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "state.json"), []byte("{}"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HIKARI_APP_PAYLOAD", payload)

	d := &daemon{log: discardLogger()}
	d.pruneLegacyPayload()

	if _, err := os.Stat(payload); !os.IsNotExist(err) {
		t.Fatalf("the old payload is still there (stat err = %v)", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "state.json")); err != nil {
		t.Fatalf("pruning took a neighbour with it: %v", err)
	}
}

// The image must run its own tree: the old fallback to a build in the data dir is
// what turned one half-written update into an AppImage that never started again.
func TestAppRunDoesNotRunALegacyPayload(t *testing.T) {
	script, err := os.ReadFile(filepath.Join("..", "..", "packaging", "appimage", "AppRun"))
	if err != nil {
		t.Fatal(err)
	}
	for _, forbidden := range []string{"payload=", `"$payload"`} {
		if strings.Contains(string(script), forbidden) {
			t.Fatalf("AppRun still prefers a build in the data dir (%q)", forbidden)
		}
	}
}
