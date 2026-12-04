package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Regression: the window used to start the daemon from beside itself, which in
// an AppImage is the FUSE mount. The mount is detached when the window closes,
// taking the daemon's binary and payload with it. Inside an image the stable
// copy AppRun keeps under the data dir must win, and the daemon must be told
// that copy is its payload dir.
func TestStartDaemonPrefersTheStableAppImageCopy(t *testing.T) {
	data := t.TempDir()
	t.Setenv("XDG_DATA_HOME", data)
	t.Setenv("APPIMAGE", filepath.Join(t.TempDir(), "hikari.AppImage"))

	dir := filepath.Join(data, "hikari", "runtime")
	binDir := filepath.Join(dir, "usr", "bin")
	if err := os.MkdirAll(binDir, 0o755); err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(t.TempDir(), "started")
	script := "#!/bin/sh\nprintf '%s' \"$HIKARI_APPIMAGE_DIR\" > '" + marker + "'\n"
	if err := os.WriteFile(filepath.Join(binDir, "hikarid"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}

	h := newHost()
	if err := h.StartDaemon(); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if b, err := os.ReadFile(marker); err == nil {
			if string(b) != dir {
				t.Fatalf("daemon payload dir = %q, want the stable copy %q", b, dir)
			}
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("the stable daemon copy was never started")
}

func TestRuntimeDaemonSkipsANonExecutableCopy(t *testing.T) {
	data := t.TempDir()
	t.Setenv("XDG_DATA_HOME", data)
	binDir := filepath.Join(data, "hikari", "runtime", "usr", "bin")
	if err := os.MkdirAll(binDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(binDir, "hikarid"), []byte("partial"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := runtimeDaemon(); ok {
		t.Fatal("a half-written, non-executable copy must not be started")
	}
}
