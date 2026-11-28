package steam

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"hikari/internal/library"
)

func fixtureRoots(t *testing.T) []string {
	t.Helper()
	dir := t.TempDir()
	r1 := filepath.Join(dir, "root1")
	r2 := filepath.Join(dir, "root2")
	copyTree(t, "testdata/root1", r1)
	copyTree(t, "testdata/root2", r2)
	rewrite := func(path string) {
		b, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		s := strings.ReplaceAll(string(b), "REPLACED_ROOT1", r1)
		s = strings.ReplaceAll(s, "REPLACED_ROOT2", r2)
		if err := os.WriteFile(path, []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	rewrite(filepath.Join(r1, "steamapps", "libraryfolders.vdf"))
	return []string{r1}
}

func copyTree(t *testing.T, src, dst string) {
	t.Helper()
	err := filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, path)
		target := filepath.Join(dst, rel)
		if info.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		return os.WriteFile(target, b, 0o600)
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestListAcrossLibraries(t *testing.T) {
	p := NewWithRoots(fixtureRoots(t)...)
	games, err := p.List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(games) != 2 {
		t.Fatalf("want 2 games, got %+v", games)
	}
	var hl, sos library.Game
	for _, g := range games {
		switch g.ID {
		case "546050":
			hl = g
		case "1593500":
			sos = g
		}
	}
	if hl.Title != "Half-Life 2: Ep One" || !hl.Installed {
		t.Fatalf("installed game wrong: %+v", hl)
	}
	if hl.Store != library.StoreSteam || hl.Runner != library.RunnerSteam {
		t.Fatalf("identity wrong: %+v", hl)
	}
	if !strings.Contains(hl.InstallPath, "steamapps/common/Half-Life 2 Episode One") {
		t.Fatalf("install path: %q", hl.InstallPath)
	}
	if hl.Artwork.Square == "" || !strings.HasSuffix(hl.Artwork.Square, "librarycache/546050/library_600x900.jpg") {
		t.Fatalf("artwork: %+v", hl.Artwork)
	}
	if sos.Installed {
		t.Fatalf("downloading game must not be installed: %+v", sos)
	}
	if sos.Title != "Sea of Stars" {
		t.Fatalf("title: %q", sos.Title)
	}
}

// StateFlags is a bitmask. A game that is installed but needs an update reads
// 6 (4|2), not 4, and must still be shown as installed.
func TestStateFlagsBitmask(t *testing.T) {
	for _, tc := range []struct {
		value string
		want  bool
	}{
		{"4", true}, {"6", true}, {"68", true}, {"1028", true},
		{"2", false}, {"0", false}, {"", false}, {"garbage", false},
	} {
		if got := stateFlagsInstalled(tc.value); got != tc.want {
			t.Errorf("StateFlags %q: got %v, want %v", tc.value, got, tc.want)
		}
	}
}

func TestManifestWithUpdateFlagsIsInstalled(t *testing.T) {
	lib := t.TempDir()
	if err := os.MkdirAll(filepath.Join(lib, "steamapps", "common", "Game"), 0o755); err != nil {
		t.Fatal(err)
	}
	manifest := filepath.Join(lib, "steamapps", "appmanifest_1.acf")
	acf := `"AppState" { "appid" "1" "name" "Game" "installdir" "Game" "StateFlags" "6" }`
	if err := os.WriteFile(manifest, []byte(acf), 0o600); err != nil {
		t.Fatal(err)
	}
	g, ok := parseManifest(manifest, lib)
	if !ok {
		t.Fatal("manifest was not parsed")
	}
	if !g.Installed {
		t.Fatalf("a game with StateFlags 6 must be installed: %+v", g)
	}
}

func TestMissingRootIsQuiet(t *testing.T) {
	p := NewWithRoots(filepath.Join(t.TempDir(), "absent"))
	games, err := p.List(context.Background())
	if err != nil || len(games) != 0 {
		t.Fatalf("absent root: %+v %v", games, err)
	}
}

func TestParseVDF(t *testing.T) {
	doc, err := parseVDF(`"root" { "k" "v" "n" { "deep" "1" } }`)
	if err != nil {
		t.Fatal(err)
	}
	if vdfString(doc, "root", "k") != "v" {
		t.Fatal("flat value")
	}
	if vdfString(doc, "root", "n", "deep") != "1" {
		t.Fatal("nested value")
	}
	if _, err := parseVDF(`"a" "b" }`); err == nil {
		t.Fatal("trailing junk must error")
	}
	if _, err := parseVDF(`{ "a" "unterminated }`); err == nil {
		t.Fatal("unterminated string must error")
	}
	doc, err = parseVDF("{ // line comment\n \"a\" bare\n}")
	if err != nil {
		t.Fatal(err)
	}
	if vdfString(doc, "a") != "bare" {
		t.Fatalf("bare value: %q", vdfString(doc, "a"))
	}
}

func TestLaunchOptionsHint(t *testing.T) {
	if got := LaunchOptions("dxgi.dll"); got != "WINEDLLOVERRIDES=dxgi=n,b %command%" {
		t.Fatalf("launch options: %q", got)
	}
	if got := LaunchOptions("winmm.dll"); got != "WINEDLLOVERRIDES=winmm=n,b %command%" {
		t.Fatalf("launch options: %q", got)
	}
	if got := LaunchOptions(""); got != "WINEDLLOVERRIDES=dxgi=n,b %command%" {
		t.Fatalf("default: %q", got)
	}
}

func TestSteamArtFindsEveryCacheLayout(t *testing.T) {
	root := t.TempDir()
	app := filepath.Join(root, "appcache", "librarycache", "5172140")
	hash := filepath.Join(app, "33ce64b175c8ac728007a4024bfca399201d5e98")
	if err := os.MkdirAll(hash, 0o755); err != nil {
		t.Fatal(err)
	}
	portrait := filepath.Join(app, "library_600x900.jpg")
	header := filepath.Join(hash, "library_header.jpg")
	for _, p := range []string{portrait, header} {
		if err := os.WriteFile(p, []byte("jpg"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	art := steamArt(root, "5172140")
	if art.Square != portrait {
		t.Errorf("Square = %q, want the flat portrait", art.Square)
	}
	if art.Cover != header {
		t.Errorf("Cover = %q, want the hashed header", art.Cover)
	}

	capsule := filepath.Join(hash, "library_capsule.jpg")
	if err := os.WriteFile(capsule, []byte("jpg"), 0o644); err != nil {
		t.Fatal(err)
	}
	os.Remove(portrait)
	if art := steamArt(root, "5172140"); art.Square != capsule {
		t.Errorf("Square = %q, want the capsule fallback", art.Square)
	}

	art = steamArt(t.TempDir(), "999")
	if !strings.HasPrefix(art.Square, "https://cdn.akamai.steamstatic.com/steam/apps/999/") ||
		!strings.HasPrefix(art.Cover, "https://cdn.akamai.steamstatic.com/steam/apps/999/") {
		t.Errorf("no-cache art = %+v, want CDN URLs", art)
	}
}

func TestRootWithoutLibraryFoldersStillListsGames(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "steamapps", "common", "Game"), 0o755); err != nil {
		t.Fatal(err)
	}
	manifest := filepath.Join(root, "steamapps", "appmanifest_1.acf")
	acf := `"AppState" { "appid" "1" "name" "Game" "installdir" "Game" "StateFlags" "4" }`
	if err := os.WriteFile(manifest, []byte(acf), 0o600); err != nil {
		t.Fatal(err)
	}
	games, err := NewWithRoots(root).List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(games) != 1 || games[0].ID != "1" || !games[0].Installed {
		t.Fatalf("games = %+v, want the one installed manifest", games)
	}
}
