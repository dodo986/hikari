package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const defaultRepo = "dodo986/hikari"

type Info struct {
	Current string `json:"current"`
	Commit  string `json:"commit,omitempty"`
	Latest  string `json:"latest,omitempty"`
	// Version names the release an AppImage is offered, so a client can say
	// "Hikari 0.9.1 is available" instead of showing a commit.
	Version   string `json:"version,omitempty"`
	Available bool   `json:"available"`
	Behind    int    `json:"behind,omitempty"`
	Branch    string `json:"branch,omitempty"`
	URL       string `json:"url,omitempty"`
	Notes     string `json:"notes,omitempty"`

	Sha string `json:"-"`
}

// Checker tracks the source branch instead of releases, so a build is out of
// date as soon as a commit lands rather than when somebody publishes. An
// AppImage is the exception: it can only take a whole published file, so it asks
// the releases for the AppImage that replaces it (FindInstaller).
type Checker struct {
	Repo     string
	Branch   string
	Base     string
	Codeload string
	Client   *http.Client
	// Fetcher downloads whole files. It is separate from Client because that one
	// keeps the small API replies short: a whole AppImage cannot arrive in 20s.
	Fetcher *http.Client
}

func New(repo string) *Checker {
	if repo == "" {
		repo = defaultRepo
	}
	return &Checker{
		Repo:     repo,
		Branch:   "main",
		Base:     "https://api.github.com",
		Codeload: "https://codeload.github.com",
		Client:   &http.Client{Timeout: 20 * time.Second},
		Fetcher:  &http.Client{Timeout: 30 * time.Minute},
	}
}

type commit struct {
	Sha    string `json:"sha"`
	Commit struct {
		Message string `json:"message"`
		Author  struct {
			Date time.Time `json:"date"`
		} `json:"author"`
	} `json:"commit"`
	HTMLURL string `json:"html_url"`
}

func (c *Checker) commits(ctx context.Context, perPage int) ([]commit, error) {
	url := fmt.Sprintf("%s/repos/%s/commits?sha=%s&per_page=%d", c.Base, c.Repo, c.Branch, perPage)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := c.Client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("commit check: status %d", resp.StatusCode)
	}
	var out []commit
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&out); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("commit check: %s has no commits", c.Branch)
	}
	return out, nil
}

// Check reports how far the running build is behind the branch head. A build
// without a stamped commit cannot answer, so it only reports the head.
func (c *Checker) Check(ctx context.Context, current, commit string) (Info, error) {
	info := Info{Current: current, Commit: commit, Branch: c.Branch}
	history, err := c.commits(ctx, 60)
	if err != nil {
		return info, err
	}
	head := history[0]
	info.Latest, info.Sha = short(head.Sha), head.Sha
	info.URL = fmt.Sprintf("https://github.com/%s/compare/%s...%s", c.Repo, commit, c.Branch)
	if commit == "" {
		info.Notes = subject(head)
		return info, nil
	}
	if sameCommit(commit, head.Sha) {
		return info, nil
	}
	ahead := subjects(history[:1])
	for i, cm := range history {
		if sameCommit(commit, cm.Sha) {
			info.Behind = i
			ahead = subjects(history[:i])
			break
		}
	}
	if info.Behind == 0 && !sameCommit(commit, head.Sha) {
		// The build commit is older than the page of history we fetched.
		// Report that page length as a lower bound instead of a negative
		// count, which clients would print as "behind -1 commits".
		info.Behind = len(history)
	}
	info.Available = true
	info.Notes = ahead
	return info, nil
}

func subjects(list []commit) string {
	var lines []string
	for _, cm := range list {
		lines = append(lines, "- "+subject(cm))
	}
	return strings.Join(lines, "\n")
}

func subject(cm commit) string {
	line := strings.TrimSpace(cm.Commit.Message)
	if i := strings.IndexByte(line, '\n'); i >= 0 {
		line = line[:i]
	}
	return line
}

func sameCommit(a, b string) bool {
	a, b = strings.ToLower(strings.TrimSpace(a)), strings.ToLower(strings.TrimSpace(b))
	if len(a) < 7 || len(b) < 7 {
		return a == b
	}
	return strings.HasPrefix(a, b) || strings.HasPrefix(b, a)
}

// VersionAtLeast reports whether a is b or newer, so building an older tree over
// a newer install can be refused.
func VersionAtLeast(a, b string) bool {
	pa, pb := parseVersion(a), parseVersion(b)
	for i := 0; i < 3; i++ {
		if pa[i] != pb[i] {
			return pa[i] > pb[i]
		}
	}
	return true
}

func parseVersion(v string) [3]int {
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	if i := strings.IndexAny(v, "-+"); i >= 0 {
		v = v[:i]
	}
	var out [3]int
	parts := strings.Split(v, ".")
	for i := 0; i < 3 && i < len(parts); i++ {
		n, _ := strconv.Atoi(strings.TrimSpace(parts[i]))
		out[i] = n
	}
	return out
}

func short(sha string) string {
	if len(sha) > 8 {
		return sha[:8]
	}
	return sha
}

// Source fetches the tree of one commit and returns the archive path and its
// digest, so an install can build what the branch actually holds.
func (c *Checker) Source(ctx context.Context, info Info, dest string, progress func(done int64)) (string, string, error) {
	if info.Sha == "" {
		return "", "", fmt.Errorf("the update check did not name a commit to build")
	}
	url := fmt.Sprintf("%s/%s/tar.gz/%s", c.Codeload, c.Repo, info.Sha)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", "", err
	}
	resp, err := c.Client.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", "", fmt.Errorf("fetching the source: status %d", resp.StatusCode)
	}
	file := filepath.Join(dest, fmt.Sprintf("source-%s.tar.gz", short(info.Sha)))
	f, err := os.Create(file)
	if err != nil {
		return "", "", err
	}
	hash := sha256.New()
	var done int64
	buf := make([]byte, 256*1024)
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := f.Write(buf[:n]); werr != nil {
				f.Close()
				os.Remove(file)
				return "", "", werr
			}
			hash.Write(buf[:n])
			done += int64(n)
			if progress != nil {
				progress(done)
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			f.Close()
			os.Remove(file)
			return "", "", rerr
		}
	}
	if err := f.Close(); err != nil {
		return "", "", err
	}
	return file, hex.EncodeToString(hash.Sum(nil)), nil
}

// Release is one published GitHub release, trimmed to what an in-place update
// needs: its version, its notes and the files it carries.
type Release struct {
	Tag    string  `json:"tag_name"`
	Body   string  `json:"body"`
	URL    string  `json:"html_url"`
	Draft  bool    `json:"draft"`
	Assets []Asset `json:"assets"`
}

// Asset is one file attached to a release.
type Asset struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
	URL  string `json:"browser_download_url"`
}

// Install is the release file an AppImage is replaced with, and the checksum
// sidecar that proves it.
type Install struct {
	Version string
	Tag     string
	Notes   string
	URL     string
	File    Asset
	Sum     Asset
}

const (
	appImageExt = ".AppImage"
	// notesLimit keeps a release body from filling the update reply.
	notesLimit = 2000
)

var hexDigest = regexp.MustCompile(`^[0-9a-fA-F]{64}$`)

// ArchName is the name the release assets use for a GOARCH.
func ArchName(goarch string) string {
	switch goarch {
	case "amd64":
		return "x86_64"
	case "arm64":
		return "aarch64"
	case "386":
		return "i686"
	case "arm":
		return "armhf"
	}
	return goarch
}

// Newer reports whether version a is strictly newer than b. Only the numeric
// part counts, so a snapshot of the same number is not newer than its release.
func Newer(a, b string) bool {
	if strings.TrimSpace(a) == "" {
		return false
	}
	pa, pb := parseVersion(a), parseVersion(b)
	for i := 0; i < 3; i++ {
		if pa[i] != pb[i] {
			return pa[i] > pb[i]
		}
	}
	return false
}

type releaseList []Release

func (c *Checker) releases(ctx context.Context) (releaseList, error) {
	url := fmt.Sprintf("%s/repos/%s/releases?per_page=30", c.Base, c.Repo)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := c.Client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("release check: status %d", resp.StatusCode)
	}
	var out releaseList
	if err := json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(&out); err != nil {
		return nil, err
	}
	return out, nil
}

// FindInstaller picks the newest published release that is newer than current and
// carries an AppImage for arch (with its .sha256 beside it). It returns nil, nil
// when there is nothing to install, so a copy that is up to date is not an error.
func (c *Checker) FindInstaller(ctx context.Context, current, arch string) (*Install, error) {
	releases, err := c.releases(ctx)
	if err != nil {
		return nil, err
	}
	for _, rel := range releases {
		if rel.Draft {
			continue
		}
		version := strings.TrimPrefix(strings.TrimSpace(rel.Tag), "v")
		if !Newer(version, current) {
			continue
		}
		file, sum, ok := rel.installer(arch)
		if !ok {
			continue
		}
		return &Install{
			Version: version,
			Tag:     rel.Tag,
			Notes:   clip(rel.Body, notesLimit),
			URL:     rel.URL,
			File:    file,
			Sum:     sum,
		}, nil
	}
	return nil, nil
}

// installer is the AppImage of a release with the checksum file that names its
// digest. A release without a .sha256 beside its AppImage is not installable:
// nothing unverified is put in place of the running file.
func (rel Release) installer(arch string) (Asset, Asset, bool) {
	version := strings.TrimPrefix(strings.TrimSpace(rel.Tag), "v")
	file, ok := rel.asset("hikari-v" + version + "-" + arch + appImageExt)
	if !ok {
		file, ok = rel.asset("hikari-" + version + "-" + arch + appImageExt)
	}
	if !ok {
		file, ok = rel.onlyAppImage(arch)
	}
	if !ok {
		return Asset{}, Asset{}, false
	}
	sum, ok := rel.asset(file.Name + ".sha256")
	if !ok {
		return Asset{}, Asset{}, false
	}
	return file, sum, true
}

func (rel Release) asset(name string) (Asset, bool) {
	for _, a := range rel.Assets {
		if a.Name == name && a.URL != "" {
			return a, true
		}
	}
	return Asset{}, false
}

// onlyAppImage falls back to a release that carries exactly one AppImage: the
// architecture is normally in the name, but a fork need not spell it our way.
func (rel Release) onlyAppImage(arch string) (Asset, bool) {
	var forArch, all []Asset
	for _, a := range rel.Assets {
		if a.URL == "" || !strings.HasSuffix(a.Name, appImageExt) {
			continue
		}
		all = append(all, a)
		if strings.Contains(a.Name, "-"+arch+".") || strings.Contains(a.Name, "_"+arch+".") {
			forArch = append(forArch, a)
		}
	}
	if len(forArch) == 1 {
		return forArch[0], true
	}
	if len(all) == 1 {
		return all[0], true
	}
	return Asset{}, false
}

func clip(text string, max int) string {
	text = strings.TrimSpace(text)
	if len(text) > max {
		return text[:max]
	}
	return text
}

// Checksum reads a release's .sha256 sidecar and returns the digest it names.
func (c *Checker) Checksum(ctx context.Context, a Asset) (string, error) {
	if a.URL == "" {
		return "", fmt.Errorf("the release has no checksum file")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, a.URL, nil)
	if err != nil {
		return "", err
	}
	resp, err := c.Client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("fetching %s: status %d", a.Name, resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<10))
	if err != nil {
		return "", err
	}
	fields := strings.Fields(string(raw))
	if len(fields) == 0 || !hexDigest.MatchString(fields[0]) {
		return "", fmt.Errorf("%s does not name a sha256", a.Name)
	}
	return strings.ToLower(fields[0]), nil
}

// Download streams an asset to dest and only leaves it there once its length and
// SHA-256 match. A file in flight is dest.part, so dest itself is whole or absent.
func (c *Checker) Download(ctx context.Context, a Asset, sha, dest string, progress func(done int64)) error {
	if a.URL == "" {
		return fmt.Errorf("the release has no file to download")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, a.URL, nil)
	if err != nil {
		return err
	}
	client := c.Fetcher
	if client == nil {
		client = c.Client
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("downloading %s: status %d", a.Name, resp.StatusCode)
	}
	part := dest + ".part"
	f, err := os.Create(part)
	if err != nil {
		return err
	}
	abort := func(err error) error {
		f.Close()
		os.Remove(part)
		return err
	}
	hash := sha256.New()
	buf := make([]byte, 256*1024)
	var done int64
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := f.Write(buf[:n]); werr != nil {
				return abort(werr)
			}
			hash.Write(buf[:n])
			done += int64(n)
			if progress != nil {
				progress(done)
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return abort(rerr)
		}
	}
	if a.Size > 0 && done != a.Size {
		return abort(fmt.Errorf("%s is %d bytes, the release lists %d", a.Name, done, a.Size))
	}
	got := hex.EncodeToString(hash.Sum(nil))
	if !strings.EqualFold(got, sha) {
		return abort(fmt.Errorf("%s does not match its sha256", a.Name))
	}
	if err := f.Close(); err != nil {
		os.Remove(part)
		return err
	}
	if err := os.Rename(part, dest); err != nil {
		os.Remove(part)
		return err
	}
	return nil
}
