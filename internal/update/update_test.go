package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func commitsServer(t *testing.T, shas []string) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/repos/dodo986/hikari/commits") {
			http.NotFound(w, r)
			return
		}
		if got := r.URL.Query().Get("sha"); got != "main" {
			t.Errorf("asked for branch %q", got)
		}
		var out []map[string]any
		for _, sha := range shas {
			out = append(out, map[string]any{
				"sha": sha,
				"commit": map[string]any{
					"message": "fix: something\n\nbody that is not shown",
					"author":  map[string]any{"date": "2026-10-27T10:00:00Z"},
				},
			})
		}
		json.NewEncoder(w).Encode(out)
	}))
}

func TestCheckCountsTheCommitsSinceTheBuild(t *testing.T) {
	server := commitsServer(t, []string{"cccc2222aaaa", "bbbb1111aaaa", "aaaa0000aaaa"})
	defer server.Close()
	checker := New("dodo986/hikari")
	checker.Base = server.URL

	info, err := checker.Check(context.Background(), "0.8.2", "aaaa0000")
	if err != nil {
		t.Fatal(err)
	}
	if !info.Available || info.Behind != 2 {
		t.Fatalf("expected to be 2 commits behind, got available=%v behind=%d", info.Available, info.Behind)
	}
	if info.Latest != "cccc2222" || info.Sha != "cccc2222aaaa" {
		t.Fatalf("latest = %q sha = %q", info.Latest, info.Sha)
	}
	if !strings.Contains(info.Notes, "fix: something") || strings.Contains(info.Notes, "body that is not shown") {
		t.Fatalf("notes = %q", info.Notes)
	}
	if !strings.Contains(info.URL, "compare/aaaa0000...main") {
		t.Fatalf("url = %q", info.URL)
	}
}

func TestCheckIsQuietOnTheHeadCommit(t *testing.T) {
	server := commitsServer(t, []string{"cccc2222aaaa"})
	defer server.Close()
	checker := New("")
	checker.Base = server.URL

	info, err := checker.Check(context.Background(), "0.8.2", "cccc2222")
	if err != nil {
		t.Fatal(err)
	}
	if info.Available {
		t.Fatal("the head commit must not look like an update")
	}
}

func TestCheckReportsAnUnstampedBuildWithoutOfferingOne(t *testing.T) {
	server := commitsServer(t, []string{"cccc2222aaaa"})
	defer server.Close()
	checker := New("")
	checker.Base = server.URL

	info, err := checker.Check(context.Background(), "dev", "")
	if err != nil {
		t.Fatal(err)
	}
	if info.Available || info.Latest != "cccc2222" {
		t.Fatalf("a build with no commit stamp should only report the head: %+v", info)
	}
}

func TestCheckAcceptsAFullCommitAgainstAShortOne(t *testing.T) {
	server := commitsServer(t, []string{"cccc2222deadbeefdeadbeefdeadbeefdeadbeef"})
	defer server.Close()
	checker := New("")
	checker.Base = server.URL

	info, err := checker.Check(context.Background(), "0.8.2", "cccc2222")
	if err != nil {
		t.Fatal(err)
	}
	if info.Available {
		t.Fatal("a short prefix of the head commit must match it")
	}
}

func TestSourceFetchesTheCommitArchive(t *testing.T) {
	body := []byte("pretend tarball")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/dodo986/hikari/tar.gz/cccc2222aaaa" {
			http.NotFound(w, r)
			return
		}
		w.Write(body)
	}))
	defer server.Close()
	checker := New("")
	checker.Codeload = server.URL

	dir := t.TempDir()
	var seen int64
	path, sum, err := checker.Source(context.Background(), Info{Sha: "cccc2222aaaa"}, dir, func(done int64) { seen = done })
	if err != nil {
		t.Fatal(err)
	}
	if seen != int64(len(body)) {
		t.Fatalf("progress reported %d of %d bytes", seen, len(body))
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(body) {
		t.Fatalf("saved %q", got)
	}
	if len(sum) != 64 {
		t.Fatalf("digest = %q", sum)
	}
	if filepath.Base(path) != "source-cccc2222.tar.gz" {
		t.Fatalf("saved as %s", filepath.Base(path))
	}
}

// The commits endpoint returns one page (60 entries). A build older than that
// must not be reported as "behind -1 commits".
func TestCheckDoesNotReportANegativeCount(t *testing.T) {
	shas := make([]string, 60)
	for i := range shas {
		shas[i] = fmt.Sprintf("%012x", i+1)
	}
	server := commitsServer(t, shas)
	defer server.Close()
	checker := New("dodo986/hikari")
	checker.Base = server.URL

	info, err := checker.Check(context.Background(), "0.8.2", "oldbuild")
	if err != nil {
		t.Fatal(err)
	}
	if !info.Available {
		t.Fatal("an unknown older commit should offer an update")
	}
	if info.Behind < 1 {
		t.Fatalf("Behind = %d, want a positive lower bound", info.Behind)
	}
}

// releaseFactory makes a release the way the GitHub API describes it: a tag, a
// body and a list of attached file names.
func releaseFactory(tag string, draft bool, files ...string) map[string]any {
	assets := make([]map[string]any, 0, len(files))
	for _, name := range files {
		assets = append(assets, map[string]any{"name": name, "size": 0})
	}
	return map[string]any{
		"tag_name": tag,
		"body":     "the notes for " + tag,
		"html_url": "https://example.test/releases/" + tag,
		"draft":    draft,
		"assets":   assets,
	}
}

// releaseServer serves a releases list and the attached files, filling in the
// asset addresses once it knows its own.
func releaseServer(t *testing.T, releases []map[string]any, files map[string][]byte) *httptest.Server {
	t.Helper()
	var base string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasPrefix(r.URL.Path, "/repos/dodo986/hikari/releases"):
			if got := r.URL.Query().Get("per_page"); got != "30" {
				t.Errorf("asked for %q per page", got)
			}
			json.NewEncoder(w).Encode(releases)
		case strings.HasPrefix(r.URL.Path, "/dl/"):
			body, ok := files[strings.TrimPrefix(r.URL.Path, "/dl/")]
			if !ok {
				http.NotFound(w, r)
				return
			}
			w.Write(body)
		default:
			http.NotFound(w, r)
		}
	}))
	base = server.URL
	for _, rel := range releases {
		assets, _ := rel["assets"].([]map[string]any)
		for _, a := range assets {
			a["browser_download_url"] = base + "/dl/" + a["name"].(string)
		}
	}
	return server
}

func digestOf(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func TestNewerComparesTheVersionNumber(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"0.9.1", "0.9.0", true},
		{"0.9.0", "0.9.1", false},
		{"0.9.0", "0.9.0", false},
		{"v0.10.0", "0.9.9", true},
		{"0.9.0", "", true},
		{"", "0.9.0", false},
		{"0.0.0-snapshot-abc123", "0.9.0", false},
		{"0.9.1-beta", "0.9.0", true},
	}
	for _, c := range cases {
		if got := Newer(c.a, c.b); got != c.want {
			t.Errorf("Newer(%q, %q) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

func TestArchNameSpellsTheReleaseArchitecture(t *testing.T) {
	for goarch, want := range map[string]string{
		"amd64": "x86_64", "arm64": "aarch64", "386": "i686", "arm": "armhf", "riscv64": "riscv64",
	} {
		if got := ArchName(goarch); got != want {
			t.Errorf("ArchName(%q) = %q, want %q", goarch, got, want)
		}
	}
}

func TestFindInstallerPicksTheNewestReleaseWithAnAppImage(t *testing.T) {
	name := "hikari-v0.9.1-x86_64.AppImage"
	releases := []map[string]any{
		releaseFactory("v0.9.3", true, name), // a draft is never offered
		releaseFactory("v0.9.2", false, "hikari-v0.9.2-x86_64.tar.gz"),
		releaseFactory("v0.9.1", false, name, name+".sha256"),
		releaseFactory("v0.9.0", false, "hikari-v0.9.0-x86_64.AppImage", "hikari-v0.9.0-x86_64.AppImage.sha256"),
	}
	server := releaseServer(t, releases, nil)
	defer server.Close()
	checker := New("dodo986/hikari")
	checker.Base = server.URL

	install, err := checker.FindInstaller(context.Background(), "0.9.0", "x86_64")
	if err != nil {
		t.Fatal(err)
	}
	if install == nil {
		t.Fatal("no installer found")
	}
	if install.Version != "0.9.1" || install.Tag != "v0.9.1" {
		t.Fatalf("version = %q tag = %q", install.Version, install.Tag)
	}
	if install.File.Name != name || install.Sum.Name != name+".sha256" {
		t.Fatalf("file = %q sum = %q", install.File.Name, install.Sum.Name)
	}
	if !strings.Contains(install.URL, "v0.9.1") {
		t.Fatalf("url = %q", install.URL)
	}
}

func TestFindInstallerIsQuietWhenNothingIsNewer(t *testing.T) {
	name := "hikari-v0.9.0-x86_64.AppImage"
	server := releaseServer(t, []map[string]any{
		releaseFactory("v0.9.0", false, name, name+".sha256"),
	}, nil)
	defer server.Close()
	checker := New("dodo986/hikari")
	checker.Base = server.URL

	for _, current := range []string{"0.9.0", "1.0.0"} {
		install, err := checker.FindInstaller(context.Background(), current, "x86_64")
		if err != nil {
			t.Fatal(err)
		}
		if install != nil {
			t.Fatalf("running %s was offered %s", current, install.Version)
		}
	}
}

// A release without the .sha256 beside its AppImage is not installable: nothing
// unverified is put in place of the running file.
func TestFindInstallerNeedsTheChecksumBesideTheAppImage(t *testing.T) {
	name := "hikari-v0.9.1-x86_64.AppImage"
	server := releaseServer(t, []map[string]any{
		releaseFactory("v0.9.1", false, name),
	}, nil)
	defer server.Close()
	checker := New("dodo986/hikari")
	checker.Base = server.URL

	install, err := checker.FindInstaller(context.Background(), "0.9.0", "x86_64")
	if err != nil {
		t.Fatal(err)
	}
	if install != nil {
		t.Fatalf("picked %s, which has no checksum", install.File.Name)
	}
}

func TestFindInstallerFallsBackToTheOnlyAppImage(t *testing.T) {
	name := "Hikari.AppImage"
	server := releaseServer(t, []map[string]any{
		releaseFactory("v0.9.1", false, name, name+".sha256"),
	}, nil)
	defer server.Close()
	checker := New("dodo986/hikari")
	checker.Base = server.URL

	install, err := checker.FindInstaller(context.Background(), "0.9.0", "x86_64")
	if err != nil {
		t.Fatal(err)
	}
	if install == nil || install.File.Name != name {
		t.Fatalf("install = %+v", install)
	}
}

func TestChecksumReadsTheSidecar(t *testing.T) {
	digest := strings.Repeat("ab", 32)
	server := releaseServer(t, nil, map[string][]byte{
		"hikari.AppImage.sha256": []byte(digest + "  hikari.AppImage\n"),
		"junk.sha256":            []byte("not a digest\n"),
	})
	defer server.Close()
	checker := New("dodo986/hikari")

	got, err := checker.Checksum(context.Background(), Asset{Name: "hikari.AppImage.sha256", URL: server.URL + "/dl/hikari.AppImage.sha256"})
	if err != nil {
		t.Fatal(err)
	}
	if got != digest {
		t.Fatalf("digest = %q", got)
	}
	if _, err := checker.Checksum(context.Background(), Asset{Name: "junk.sha256", URL: server.URL + "/dl/junk.sha256"}); err == nil {
		t.Fatal("junk must not parse as a checksum")
	}
}

func TestDownloadOnlyLeavesAWholeVerifiedFile(t *testing.T) {
	body := []byte("a whole new AppImage")
	sum := sha256.Sum256(body)
	digest := hex.EncodeToString(sum[:])
	server := releaseServer(t, nil, map[string][]byte{"hikari.AppImage": body})
	defer server.Close()
	checker := New("dodo986/hikari")

	dir := t.TempDir()
	dest := filepath.Join(dir, ".hikari.AppImage.update")
	var last int64
	if err := checker.Download(context.Background(), Asset{Name: "hikari.AppImage", Size: int64(len(body)), URL: server.URL + "/dl/hikari.AppImage"}, digest, dest, func(done int64) { last = done }); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(dest)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(body) {
		t.Fatalf("saved %q", got)
	}
	if last != int64(len(body)) {
		t.Fatalf("progress ended at %d of %d", last, len(body))
	}
	if _, err := os.Stat(dest + ".part"); !os.IsNotExist(err) {
		t.Fatalf("left the part file behind: %v", err)
	}
}

func TestDownloadRefusesAFileThatDoesNotMatch(t *testing.T) {
	body := []byte("bytes that do not match")
	server := releaseServer(t, nil, map[string][]byte{
		"short.AppImage":    body,
		"badexact.AppImage": body,
	})
	defer server.Close()
	checker := New("dodo986/hikari")
	dir := t.TempDir()

	for _, c := range []struct {
		name   string
		asset  Asset
		digest string
	}{
		{"wrong digest", Asset{Name: "badexact.AppImage", Size: int64(len(body)), URL: server.URL + "/dl/badexact.AppImage"}, strings.Repeat("0", 64)},
		{"wrong size", Asset{Name: "short.AppImage", Size: int64(len(body)) + 1, URL: server.URL + "/dl/short.AppImage"}, digestOf(body)},
	} {
		dest := filepath.Join(dir, c.name+".update")
		err := checker.Download(context.Background(), c.asset, c.digest, dest, nil)
		if err == nil {
			t.Fatalf("%s: download should have failed", c.name)
		}
		if _, statErr := os.Stat(dest); !os.IsNotExist(statErr) {
			t.Fatalf("%s: left %s in place", c.name, dest)
		}
		if _, statErr := os.Stat(dest + ".part"); !os.IsNotExist(statErr) {
			t.Fatalf("%s: left the part file in place", c.name)
		}
	}
}
