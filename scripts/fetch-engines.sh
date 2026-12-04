#!/usr/bin/env bash
# Fetch the store engines the AppImage bundles: legendary, gogdl, nile and
# comet, pinned to the releases Heroic ships and verified against the sha256
# GitHub publishes for each asset. Downloads are cached under
# ${XDG_CACHE_HOME:-~/.cache}/hikari-engines (override: HIKARI_ENGINES_CACHE),
# so a rebuild does not fetch them again. Without these, Epic/GOG/Amazon sign
# in fails on a fresh install that has none of them on PATH.
set -euo pipefail
out="${1:?usage: scripts/fetch-engines.sh <outdir> [arch]}"
arch="${2:-x86_64}"
case "$arch" in
	x86_64|aarch64) ;;
	*) echo "fetch-engines.sh: unsupported arch $arch" >&2; exit 1 ;;
esac
cache="${HIKARI_ENGINES_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/hikari-engines}"
mkdir -p "$out" "$cache"

# name|repo|tag|asset x86_64|sha256 x86_64|asset aarch64|sha256 aarch64
specs=(
	'legendary|Heroic-Games-Launcher/legendary|0.20.43|legendary_linux_x86_64|2b82497051afd95670994146e6038d6e1c98a1c60c21949def668b52aef7d3f7|legendary_linux_arm64|e28d4bed5d7635e22093d62ed4686a4d66e9c1d8bc4f1b731f834cd16d43c86a'
	'gogdl|Heroic-Games-Launcher/heroic-gogdl|v1.4.1|gogdl_linux_x86_64|685d550ee0ccc509e368da375822a44226206ffe39c5ed1bb8967014aab3dd2c|gogdl_linux_arm64|3c7cb0ebda58b1cd13797f422cfe5dcc058df72f5a0d5160ed6c9f9862758428'
	'nile|imLinguin/nile|v1.2.0|nile_linux_x86_64|d73519514df9d52c50c6feec629373cc3a0d9504e087b6c7372a8ca8a95e7bfe|nile_linux_arm64|197859c629c47e4e4d7ed1d2a290b7bef1e778f891ff8ca42ba65dbb020ba751'
	'comet|imLinguin/comet|v0.4.1|comet-x86_64-unknown-linux-gnu|868dd0b510f2c1c63a524b8e0466dd92bb2aecdb697217a690bf9effd04d3a5a|comet-aarch64-unknown-linux-gnu|33c52a7f4747e4e3340b1de955683679e33d01ba1a4fd2f9d79d7eb4dc229fc8'
)

fetch() { # url dest
	if command -v curl >/dev/null 2>&1; then
		curl -fsSL --retry 3 -o "$2" "$1"
	elif command -v wget >/dev/null 2>&1; then
		wget -q -O "$2" "$1"
	else
		echo "fetch-engines.sh: curl or wget is needed to download the engines" >&2
		return 1
	fi
}

for spec in "${specs[@]}"; do
	IFS='|' read -r name repo tag asset_x sum_x asset_a sum_a <<< "$spec"
	if [ "$arch" = x86_64 ]; then asset="$asset_x"; sum="$sum_x"; else asset="$asset_a"; sum="$sum_a"; fi
	cached="$cache/$tag-$asset"
	if [ ! -f "$cached" ] || [ "$(sha256sum "$cached" | awk '{print $1}')" != "$sum" ]; then
		echo "fetch-engines: $name $tag ($arch)"
		fetch "https://github.com/$repo/releases/download/$tag/$asset" "$cached.part"
		got="$(sha256sum "$cached.part" | awk '{print $1}')"
		if [ "$got" != "$sum" ]; then
			echo "fetch-engines.sh: $name checksum mismatch ($got != $sum)" >&2
			rm -f "$cached.part"
			exit 1
		fi
		mv -f "$cached.part" "$cached"
	fi
	install -m755 "$cached" "$out/$name"
done
echo "store engines: $out (legendary, gogdl, nile, comet)"