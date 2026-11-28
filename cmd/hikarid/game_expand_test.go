package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestExpandHome(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	for _, tc := range []struct{ given, want string }{
		{"~/Games/Hikari", filepath.Join(home, "Games/Hikari")},
		{"~", home},
		{"/absolute/path", "/absolute/path"},
		{"relative/path", "relative/path"},
	} {
		if got := expandHome(tc.given); got != tc.want {
			t.Errorf("expandHome(%q) = %q, want %q", tc.given, got, tc.want)
		}
	}
	if got := os.Getenv("HOME"); got != home {
		t.Fatal("HOME was not isolated")
	}
}
