package local

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"hikari/internal/library"
)

func TestAddListRemove(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "Game", "game.exe")
	os.MkdirAll(filepath.Dir(exe), 0o755)
	os.WriteFile(exe, []byte("MZ"), 0o755)
	reg := filepath.Join(t.TempDir(), "local_games.json")

	p := New(reg)
	g, err := p.Add(Spec{Title: "Sushi Racer", Executable: exe, Platform: "Windows", Args: []string{"-windowed"}})
	if err != nil {
		t.Fatal(err)
	}
	if g.Store != library.StoreLocal || g.Runner != library.RunnerLocal || !g.Installed {
		t.Fatalf("bad game: %+v", g)
	}
	if g.Metadata["args"] != `["-windowed"]` {
		t.Fatalf("args not kept: %+v", g.Metadata)
	}
	games, err := p.List(context.Background())
	if err != nil || len(games) != 1 || games[0].ID != g.ID {
		t.Fatalf("list: %+v %v", games, err)
	}
	if _, err := p.Add(Spec{Title: "Again", Executable: exe, Platform: "Windows"}); err == nil {
		t.Fatal("duplicate should fail")
	}
	cases := []Spec{
		{Title: "", Executable: exe, Platform: "Windows"},
		{Title: "x", Executable: "relative/path", Platform: "Windows"},
		{Title: "x", Executable: filepath.Join(dir, "missing"), Platform: "Windows"},
		{Title: "x", Executable: exe, Platform: "Mac"},
	}
	for _, c := range cases {
		if _, err := p.Add(c); err == nil {
			t.Fatalf("should reject %+v", c)
		}
	}
	p2 := New(reg)
	if games, _ := p2.List(context.Background()); len(games) != 1 {
		t.Fatal("registry not persisted")
	}
	if err := p2.Remove(g.ID); err != nil {
		t.Fatal(err)
	}
	if games, _ := p2.List(context.Background()); len(games) != 0 {
		t.Fatalf("remove failed: %+v", games)
	}
	if err := p2.Remove(g.ID); err == nil {
		t.Fatal("removing twice should fail")
	}
	if _, err := os.Stat(exe); err != nil {
		t.Fatal("remove must not delete files")
	}
}

// Clients disagree on casing: the CLI sends "Windows"/"Linux", the window
// sends lowercase "windows"/"linux". Both must be accepted and stored with
// the canonical spelling the rest of the daemon compares against.
func TestAddAcceptsAnyPlatformCasing(t *testing.T) {
	dir := t.TempDir()
	// An unknown extension with no detectable magic, so the chosen platform
	// (rather than DetectPlatform) decides what gets stored.
	exe1 := filepath.Join(dir, "game1.bin")
	if err := os.WriteFile(exe1, []byte("hello"), 0o755); err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		given string
		want  string
	}{
		{"linux", "Linux"},
		{"windows", "Windows"},
		{"LiNuX", "Linux"},
		{" WiNdOwS ", "Windows"},
	}
	for _, tc := range cases {
		// Use a fresh registry per case so the duplicate-path check does not
		// get in the way of testing the platform value.
		p := New(filepath.Join(t.TempDir(), "reg.json"))
		g, err := p.Add(Spec{Title: "Case", Executable: exe1, Platform: tc.given})
		if err != nil {
			t.Errorf("Add(%q) rejected: %v", tc.given, err)
			continue
		}
		if g.Platform != tc.want {
			t.Errorf("Add(%q) platform = %q, want %q", tc.given, g.Platform, tc.want)
		}
		entry, ok := p.Entry(g.ID)
		if !ok || entry.Spec.Platform != tc.want {
			t.Errorf("Add(%q) stored %q (found=%v), want %q", tc.given, entry.Spec.Platform, ok, tc.want)
		}
	}
}

func TestMissingExecutableShowsUninstalled(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "gone")
	os.WriteFile(exe, []byte("x"), 0o755)
	p := New(filepath.Join(t.TempDir(), "reg.json"))
	g, err := p.Add(Spec{Title: "Gone", Executable: exe, Platform: "Linux"})
	if err != nil {
		t.Fatal(err)
	}
	os.Remove(exe)
	games, _ := p.List(context.Background())
	if len(games) != 1 || games[0].ID != g.ID || games[0].Installed {
		t.Fatalf("missing exe should list as not installed: %+v", games)
	}
}

func TestDetectPlatform(t *testing.T) {
	dir := t.TempDir()
	write := func(name, magic string) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(magic), 0o755); err != nil {
			t.Fatal(err)
		}
		return p
	}
	tests := []struct {
		name, magic, want string
	}{
		{"game.exe", "garbage", "Windows"},
		{"game", "MZ\x90\x00", "Windows"},
		{"game.bin", "\x7fELF", "Linux"},
		{"run.sh", "#!/bin/sh\n", "Linux"},
		{"data.dat", "hello", ""},
	}
	for _, tc := range tests {
		got := DetectPlatform(write(tc.name, tc.magic))
		if got != tc.want {
			t.Errorf("%s: DetectPlatform = %q, want %q", tc.name, got, tc.want)
		}
	}
	if got := DetectPlatform(filepath.Join(dir, "missing")); got != "" {
		t.Errorf("missing file: got %q, want empty", got)
	}
}

func TestPlatformFollowsTheExecutable(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "Cyberpunk", "REDprelauncher.exe")
	os.MkdirAll(filepath.Dir(exe), 0o755)
	os.WriteFile(exe, []byte("MZ\x90\x00"), 0o755)
	reg := filepath.Join(t.TempDir(), "local_games.json")

	g, err := New(reg).Add(Spec{Title: "Cyberpunk", Executable: exe, Platform: "Linux"})
	if err != nil {
		t.Fatal(err)
	}
	if g.Platform != "Windows" {
		t.Fatalf("Add kept platform %q, want Windows", g.Platform)
	}

	stale := `[{"id":"local-9d90d01f","spec":{"title":"Cyberpunk",` +
		`"executable":"` + exe + `","platform":"Linux"}}]`
	if err := os.WriteFile(reg, []byte(stale), 0o644); err != nil {
		t.Fatal(err)
	}
	games, err := New(reg).List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(games) != 1 || games[0].Platform != "Windows" {
		t.Fatalf("List = %+v, want one Windows game", games)
	}
}

// The registry keeps args as a list; joining them with spaces (the old format)
// cannot represent an argument that contains one.
func TestArgsSurviveSpaces(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "Game", "game.exe")
	if err := os.MkdirAll(filepath.Dir(exe), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(exe, []byte("MZ"), 0o755); err != nil {
		t.Fatal(err)
	}
	p := New(filepath.Join(t.TempDir(), "local_games.json"))
	g, err := p.Add(Spec{
		Title: "Spaced", Executable: exe, Platform: "Windows",
		Args: []string{"-name", "My Game", "--flag=two words"},
	})
	if err != nil {
		t.Fatal(err)
	}
	games, err := p.List(context.Background())
	if err != nil || len(games) != 1 {
		t.Fatalf("list: %+v %v", games, err)
	}
	var args []string
	if err := json.Unmarshal([]byte(games[0].Metadata["args"]), &args); err != nil {
		t.Fatalf("args are not a JSON list: %q (%v)", games[0].Metadata["args"], err)
	}
	want := []string{"-name", "My Game", "--flag=two words"}
	if len(args) != len(want) {
		t.Fatalf("args = %q, want %q", args, want)
	}
	for i := range want {
		if args[i] != want[i] {
			t.Fatalf("args = %q, want %q", args, want)
		}
	}
	_ = g
}

func TestLocalRejectsRelativeArtworkAndSymlinkDuplicates(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "game.bin")
	if err := os.WriteFile(exe, []byte("hello"), 0o755); err != nil {
		t.Fatal(err)
	}
	aliasDir := filepath.Join(dir, "alias")
	if err := os.MkdirAll(aliasDir, 0o755); err != nil {
		t.Fatal(err)
	}
	alias := filepath.Join(aliasDir, "game.bin")
	if err := os.Symlink(exe, alias); err != nil {
		t.Fatal(err)
	}
	p := New(filepath.Join(t.TempDir(), "reg.json"))

	if _, err := p.Add(Spec{Title: "Relative", Executable: exe, Platform: "Linux", Artwork: "cover.jpg"}); err == nil {
		t.Fatal("a relative artwork path was accepted")
	}
	if _, err := p.Add(Spec{Title: "First", Executable: exe, Platform: "Linux"}); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Add(Spec{Title: "Alias", Executable: alias, Platform: "Linux"}); err == nil {
		t.Fatal("the same executable through a symlink was added twice")
	}
}
