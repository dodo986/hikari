package engine

import (
	"os"
	"path/filepath"
	"testing"

	"hikari/internal/config"
)

func mkEngine(t *testing.T, dir, name string, mode os.FileMode) string {
	t.Helper()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte("#!/bin/sh\nexit 0\n"), mode); err != nil {
		t.Fatal(err)
	}
	return path
}

// Regression: the AppImage shipped no store engines and Resolve only looked at
// PATH and the settings override, so Epic/GOG/Amazon sign in failed on a fresh
// install ("legendary not found"). An engine bundled in the AppImage payload
// must resolve when nothing on PATH provides it.
func TestResolveFallsBackToTheBundledEngine(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	payload := t.TempDir()
	want := mkEngine(t, filepath.Join(payload, "usr", "bin"), "legendary", 0o755)
	t.Setenv("HIKARI_APPIMAGE_DIR", payload)

	m := NewManager(config.EnginesSettings{}, nil)
	got, ok := m.Resolve(Legendary)
	if !ok || got != want {
		t.Fatalf("bundled legendary not resolved: %q ok=%v, want %q", got, ok, want)
	}
}

func TestResolvePrefersPathOverTheBundle(t *testing.T) {
	pathDir := t.TempDir()
	want := mkEngine(t, pathDir, "gogdl", 0o755)
	t.Setenv("PATH", pathDir)
	payload := t.TempDir()
	mkEngine(t, filepath.Join(payload, "usr", "bin"), "gogdl", 0o755)
	t.Setenv("HIKARI_APPIMAGE_DIR", payload)

	m := NewManager(config.EnginesSettings{}, nil)
	got, ok := m.Resolve(Gogdl)
	if !ok || got != want {
		t.Fatalf("PATH engine must win: %q ok=%v, want %q", got, ok, want)
	}
}

func TestResolvePrefersTheOverrideOverEverything(t *testing.T) {
	pathDir := t.TempDir()
	mkEngine(t, pathDir, "nile", 0o755)
	t.Setenv("PATH", pathDir)
	payload := t.TempDir()
	mkEngine(t, filepath.Join(payload, "usr", "bin"), "nile", 0o755)
	t.Setenv("HIKARI_APPIMAGE_DIR", payload)
	want := mkEngine(t, t.TempDir(), "my-nile", 0o755)

	m := NewManager(config.EnginesSettings{NileBin: want}, nil)
	got, ok := m.Resolve(Nile)
	if !ok || got != want {
		t.Fatalf("override must win: %q ok=%v, want %q", got, ok, want)
	}
}

func TestResolveSkipsANonExecutableBundle(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	payload := t.TempDir()
	mkEngine(t, filepath.Join(payload, "usr", "bin"), "comet", 0o644)
	t.Setenv("HIKARI_APPIMAGE_DIR", payload)

	m := NewManager(config.EnginesSettings{}, nil)
	if _, ok := m.Resolve(Comet); ok {
		t.Fatal("a non-executable file must not resolve as an engine")
	}
}
