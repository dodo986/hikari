#!/usr/bin/env bash
# Releases Hikari in one command, the way Valen's scripts/release.sh does: it sets
# the version everywhere it is written, commits, pushes main, and GitHub's release
# workflow builds the tarball and the AppImage and publishes the release.
#
#   scripts/release-cycle.sh          the next version: 0.9.0 -> 0.9.1
#   scripts/release-cycle.sh 0.10.0   a version of your choosing
#   scripts/release-cycle.sh --watch  also wait for the build and print the release's address
#
# Flags: --watch, --dry-run (print the version diff, change nothing), --skip-checks.
# It refuses when not on main, with uncommitted changes, when main and GitHub's
# differ, or when the version is not newer than the last release.
#
# The workflow creates the tag itself from the pushed commit, so this pushes main
# and never a tag: a tag pushed first would make the workflow skip the release.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
repo=dodo986/hikari
watch=false
dry=false
checks=true
want=""
for arg in "$@"; do
	case "$arg" in
		--watch) watch=true ;;
		--dry-run) dry=true ;;
		--skip-checks) checks=false ;;
		-h | --help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
		*) want=${arg#v} ;;
	esac
done

die() { echo "release: $*" >&2; exit 1; }

# The remote that is GitHub's dodo986/hikari, whatever it is called here.
remote=$(git remote -v | awk -v r="$repo" '$2 ~ r"(\\.git)?$" && $3 == "(push)" {print $1; exit}')
[ -n "$remote" ] || die "no git remote points at github.com/$repo"
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || die "switch to main first"
[ -z "$(git status --porcelain --untracked-files=no)" ] || die "commit or stash your changes first"

git fetch -q "$remote" main --tags
behind=$(git rev-list --count "HEAD..$remote/main")
ahead=$(git rev-list --count "$remote/main..HEAD")
[ "$behind" -eq 0 ] || die "main is $behind commit(s) behind GitHub: run 'git pull --rebase $remote main' first"
[ "$ahead" -eq 0 ] || die "main is $ahead commit(s) ahead of GitHub: push them first"

current=$(sed -n 's/^[[:space:]]*version[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' cmd/hikarid/main.go | sed -n '1p') || true
pattern='^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$'
[[ "$current" =~ $pattern ]] || die "cmd/hikarid/main.go has no usable version ($current)"

if [ -z "$want" ]; then
	want="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.$((10#${BASH_REMATCH[3]} + 1))"
fi
[[ "$want" =~ $pattern ]] || die "$want is not MAJOR.MINOR.PATCH"
tag="v$want"

# The workflow releases only when the version is newer than the newest tag.
latest=$(git tag -l 'v[0-9]*' --sort=-v:refname | sed -n '1p') || true
if [ -n "$latest" ]; then
	newest=$(printf '%s\n%s\n' "${latest#v}" "$want" | sort -V | tail -n1)
	[ "$newest" = "$want" ] && [ "$want" != "${latest#v}" ] || die "$want is not newer than $latest"
fi
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && die "$tag already exists"
git ls-remote --exit-code --tags "$remote" "refs/tags/$tag" >/dev/null 2>&1 && die "$tag already exists on GitHub"
if command -v gh >/dev/null 2>&1; then
	gh release view "$tag" -R "$repo" >/dev/null 2>&1 && die "$tag already has a release on GitHub"
fi

echo "Releasing $want (was $current) from $(git rev-parse --short HEAD) to $repo"

# Every place the version is written: the daemon and the web UI (the workflow
# takes the newer of the two), the flake's package version and the PKGBUILD.
sed -i "s/^\([[:space:]]*version[[:space:]]*=[[:space:]]*\)\"[^\"]*\"/\1\"$want\"/" cmd/hikarid/main.go
sed -i "s/^\([[:space:]]*\"version\":[[:space:]]*\)\"[^\"]*\"/\1\"$want\"/" frontend/web/package.json
sed -i "s/^\([[:space:]]*version[[:space:]]*=[[:space:]]*\)\"[^\"]*\";/\1\"$want\";/" flake.nix
sed -i "s/^pkgver=.*/pkgver=$want/" packaging/PKGBUILD

# package-lock.json carries its own version twice: once at the root and once for
# the "" package. Both are edited by their line, not by regex: the dependency
# entries below carry "version" too, at the same indentation as the second one.
lock=frontend/web/package-lock.json
root_line=$(grep -n -m1 '^  "version":' "$lock" | cut -d: -f1) || true
inner_line=$(grep -n -m1 '^      "version":' "$lock" | cut -d: -f1) || true
[ -n "$root_line" ] && [ -n "$inner_line" ] || die "package-lock.json is not the shape npm writes"
sed -i "${root_line}s/\"version\": \"[^\"]*\"/\"version\": \"$want\"/" "$lock"
sed -i "${inner_line}s/\"version\": \"[^\"]*\"/\"version\": \"$want\"/" "$lock"

tracked=(cmd/hikarid/main.go frontend/web/package.json frontend/web/package-lock.json flake.nix packaging/PKGBUILD)
if git diff --quiet -- "${tracked[@]}"; then
	die "the tree already says $want; nothing to commit (pick a newer version)"
fi

if $dry; then
	git --no-pager diff -- "${tracked[@]}"
	git checkout -- "${tracked[@]}"
	echo "dry run: $want would be committed and pushed; nothing was changed"
	exit 0
fi

# The release workflow does not run the tests before it builds, so run what CI
# would check here: a red tree must not become a release.
if $checks; then
	command -v go >/dev/null 2>&1 || die "go is needed to check the tree before releasing; install it, or pass --skip-checks"
	echo "Checking the tree (gofmt, vet, test, build)"
	unformatted=$(gofmt -l $(git ls-files '*.go' | grep -v '^vendor/'))
	[ -z "$unformatted" ] || die "gofmt wants to change: $unformatted"
	GOPROXY=off go vet ./...
	GOPROXY=off go test ./...
	GOPROXY=off go build ./...
fi

git add -- "${tracked[@]}"
git commit -q -m "release: $want"
git push -q "$remote" main
echo "Pushed $want. The build takes a few minutes: https://github.com/$repo/actions/workflows/release.yml"

if $watch; then
	command -v gh >/dev/null 2>&1 || die "gh is needed for --watch"
	sha=$(git rev-parse HEAD)
	run=""
	for _ in $(seq 1 30); do
		run=$(gh run list -R "$repo" --workflow release.yml -L 10 --json databaseId,headSha \
			--jq ".[] | select(.headSha == \"$sha\") | .databaseId" | sed -n '1p') || true
		[ -n "$run" ] && break
		sleep 6
	done
	[ -n "$run" ] || die "the release run did not show up; see https://github.com/$repo/actions/workflows/release.yml"
	if gh run watch "$run" -R "$repo" --exit-status --interval 30 >/dev/null; then
		echo "Released: https://github.com/$repo/releases/tag/$tag"
	else
		die "the build failed: https://github.com/$repo/actions/runs/$run"
	fi
fi