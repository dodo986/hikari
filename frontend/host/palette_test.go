package main

import (
	"os"
	"path/filepath"
	"testing"
)

func writeRyokuFile(t *testing.T, base, rel, body string) {
	t.Helper()
	path := filepath.Join(base, "ryoku", rel)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestPaletteStampTracksTheFile(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("XDG_CACHE_HOME", "")

	if paletteStamp() != "missing" {
		t.Fatalf("expected a missing file, got %q", paletteStamp())
	}
	writeRyokuFile(t, filepath.Join(home, ".cache"), "colors.json", `{"primary":"#ff0000"}`)
	first := paletteStamp()
	if first == "missing" {
		t.Fatal("the file should be stamped once it exists")
	}
	writeRyokuFile(t, filepath.Join(home, ".cache"), "colors.json", `{"primary":"#00ff00"}`)
	if paletteStamp() == first {
		t.Fatal("a rewritten palette should change the stamp")
	}
}

func TestReadPaletteReturnsRoles(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("XDG_CACHE_HOME", "")

	if roles := readPalette(); roles != nil {
		t.Fatal("no file should read as no palette")
	}
	writeRyokuFile(t, filepath.Join(home, ".cache"), "colors.json", `{"primary":"#00ff00","surface":"#101010"}`)
	roles, ok := readPalette().(map[string]any)
	if !ok {
		t.Fatalf("expected roles, got %T", readPalette())
	}
	if roles["primary"] != "#00ff00" {
		t.Fatalf("primary is %v", roles["primary"])
	}
}

func TestReadDesktopThemeFollowsShellAndWallpaperConfig(t *testing.T) {
	cfg := t.TempDir()
	cache := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", cfg)
	t.Setenv("XDG_CACHE_HOME", cache)
	t.Setenv("LITHIC_MODE", "")
	t.Setenv("LITHIC_DESIGN", "")
	t.Setenv("LITHIC_PALETTE_JSON", "")

	prevRelease := osReleasePath
	osReleasePath = filepath.Join(cfg, "os-release")
	t.Cleanup(func() { osReleasePath = prevRelease })
	if err := os.WriteFile(osReleasePath, []byte("ID=fedora\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	def := readDesktopTheme()
	if def.Design != "lithic" || def.Colours != "ryoku" || def.Mode != "dark" || !def.Gloss || def.Edition != "fedora" {
		t.Fatalf("unexpected default desktop theme: %+v", def)
	}

	writeRyokuFile(t, cfg, "shell.json", `{
		"showJapaneseGloss": false,
		"theme": {
			"design": "material",
			"colours": "wallpaper",
			"contrast": "high",
			"tint": "medium",
			"motion": { "reduce": true }
		}
	}`)
	writeRyokuFile(t, cache, "colors.json", `{"surface":"#18161a","primary":"#c8bfff"}`)

	got := readDesktopTheme()
	if got.Design != "material" || got.Colours != "wallpaper" || got.Mode != "follow" {
		t.Fatalf("unexpected followed theme: %+v", got)
	}
	if got.Contrast != "high" || got.Tint != "medium" || !got.ReduceMotion || got.Gloss {
		t.Fatalf("unexpected theme flags: %+v", got)
	}
	if got.Source != "wallpaper" || got.Palette["primary"] != "#c8bfff" {
		t.Fatalf("unexpected palette source: %+v", got)
	}
}
