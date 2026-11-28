package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// paletteTick is how often desktop theme and palette files are re-checked.
const paletteTick = time.Second

var osReleasePath = "/etc/os-release"

// DesktopTheme carries the Ryoku desktop's active style, colour source, mode,
// contrast, tint, reduced-motion preference, kanji gloss switch, edition
// identifier, and raw Material palette roles into the web view.
type DesktopTheme struct {
	Design       string         `json:"design"`
	Colours      string         `json:"colours"`
	Mode         string         `json:"mode"`
	Contrast     string         `json:"contrast"`
	Tint         string         `json:"tint"`
	ReduceMotion bool           `json:"reduceMotion"`
	Gloss        bool           `json:"gloss"`
	Edition      string         `json:"edition,omitempty"`
	Source       string         `json:"source"`
	Palette      map[string]any `json:"palette,omitempty"`
}

func configHome() string {
	if v := os.Getenv("XDG_CONFIG_HOME"); v != "" {
		return v
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".config")
}

func cacheHome() string {
	if v := os.Getenv("XDG_CACHE_HOME"); v != "" {
		return v
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".cache")
}

func shellPath() string {
	dir := configHome()
	if dir == "" {
		return ""
	}
	return filepath.Join(dir, "ryoku", "shell.json")
}

func themePath() string {
	dir := configHome()
	if dir == "" {
		return ""
	}
	return filepath.Join(dir, "ryoku", "theme.json")
}

func matugenPath() string {
	dir := configHome()
	if dir == "" {
		return ""
	}
	return filepath.Join(dir, "ryoku", "matugen.json")
}

func palettePath() string {
	dir := cacheHome()
	if dir == "" {
		return ""
	}
	return filepath.Join(dir, "ryoku", "colors.json")
}

func readJSONObject(path string) map[string]any {
	if path == "" {
		return nil
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var out map[string]any
	if err := json.Unmarshal(b, &out); err != nil {
		return nil
	}
	return out
}

func colorMap(obj map[string]any) map[string]any {
	if len(obj) == 0 {
		return nil
	}
	out := make(map[string]any)
	for k, v := range obj {
		if s, ok := v.(string); ok && strings.HasPrefix(s, "#") {
			out[k] = s
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// readPalette is the wallpaper's colour roles, or nil when Ryoku has not
// generated them and the compiled defaults should stand.
func readPalette() any {
	roles := colorMap(readJSONObject(palettePath()))
	if roles == nil {
		return nil
	}
	return roles
}

func validDesign(name string) (string, bool) {
	switch name {
	case "lithic", "material", "adwaita", "fluent":
		return name, true
	}
	return "lithic", false
}

func validDesktopMode(name string) (string, bool) {
	switch name {
	case "dark", "light", "follow":
		return name, true
	}
	return "dark", false
}

func validContrast(name string) string {
	if name == "high" {
		return "high"
	}
	return "standard"
}

func validTint(name string) string {
	switch name {
	case "low", "medium":
		return name
	}
	return "off"
}

func hexLuma(value any) (float64, bool) {
	s, ok := value.(string)
	if !ok || !strings.HasPrefix(s, "#") || (len(s) != 7 && len(s) != 9) {
		return 0, false
	}
	r, errR := strconv.ParseUint(s[1:3], 16, 8)
	g, errG := strconv.ParseUint(s[3:5], 16, 8)
	b, errB := strconv.ParseUint(s[5:7], 16, 8)
	if errR != nil || errG != nil || errB != nil {
		return 0, false
	}
	return (0.299*float64(r) + 0.587*float64(g) + 0.114*float64(b)) / 255, true
}

func readEdition(path string) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	var id, idLike string
	for line := range strings.SplitSeq(string(b), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		v = strings.Trim(strings.TrimSpace(v), `"'`)
		switch strings.TrimSpace(k) {
		case "ID":
			id = strings.ToLower(v)
		case "ID_LIKE":
			idLike = strings.ToLower(v)
		}
	}
	for _, candidate := range append([]string{id}, strings.Fields(idLike)...) {
		switch candidate {
		case "fedora", "nixos", "void":
			return candidate
		}
	}
	return ""
}

// readDesktopTheme mirrors lithic/library/go/palette/desktop.go so Hikari follows
// shell.json, theme.json, matugen.json, colors.json, and os-release live.
func readDesktopTheme() DesktopTheme {
	shell := readJSONObject(shellPath())
	look, _ := shell["theme"].(map[string]any)
	wallpaper := colorMap(readJSONObject(palettePath()))

	dt := DesktopTheme{
		Design:   "lithic",
		Colours:  "ryoku",
		Mode:     "dark",
		Contrast: "standard",
		Tint:     "off",
		Gloss:    true,
		Source:   "signature",
	}

	if name, ok := look["design"].(string); ok {
		if parsed, ok := validDesign(name); ok {
			dt.Design = parsed
		}
	}
	if forced, ok := validDesign(os.Getenv("LITHIC_DESIGN")); ok {
		dt.Design = forced
	}
	if motion, ok := look["motion"].(map[string]any); ok {
		dt.ReduceMotion, _ = motion["reduce"].(bool)
	}
	if gloss, ok := shell["showJapaneseGloss"].(bool); ok {
		dt.Gloss = gloss
	}

	if forced, ok := validDesktopMode(os.Getenv("LITHIC_MODE")); ok {
		dt.Mode = forced
		if forced == "follow" {
			dt.Colours = "wallpaper"
		}
	} else {
		tone := ""
		if matugen := readJSONObject(matugenPath()); matugen != nil {
			if value, _ := matugen["mode"].(string); value == "dark" || value == "light" {
				tone = value
			}
		}
		luma, hasSurface := hexLuma(wallpaper["surface"])
		light := tone == "light" || (tone == "" && hasSurface && luma > 0.5)
		switch {
		case look["colours"] == "wallpaper":
			dt.Mode = "follow"
			dt.Colours = "wallpaper"
		case light:
			dt.Mode = "light"
		default:
			dt.Mode = "dark"
		}
	}
	contrast, _ := look["contrast"].(string)
	tint, _ := look["tint"].(string)
	dt.Contrast = validContrast(contrast)
	dt.Tint = validTint(tint)

	roles := make(map[string]any)
	if dt.Mode == "follow" {
		if hostPath := os.Getenv("LITHIC_PALETTE_JSON"); hostPath != "" {
			if obj := readJSONObject(hostPath); obj != nil {
				if nested, ok := obj["themePalette"].(map[string]any); ok {
					obj = nested
				}
				if parsed := colorMap(obj); len(parsed) > 0 {
					roles = parsed
					dt.Source = "host"
				}
			}
		}
		if dt.Source == "signature" {
			themeCfg := readJSONObject(themePath())
			followWallpaper := true
			if v, ok := themeCfg["followWallpaper"].(bool); ok {
				followWallpaper = v
			}
			if followWallpaper && len(wallpaper) > 0 {
				for k, v := range wallpaper {
					roles[k] = v
				}
				dt.Source = "wallpaper"
			}
			if nested, ok := shell["themePalette"].(map[string]any); ok {
				if named := colorMap(nested); len(named) > 0 {
					for k, v := range named {
						roles[k] = v
					}
					dt.Source = "scheme"
				}
			}
		}
	}

	if len(roles) > 0 {
		dt.Palette = roles
	}
	if dt.Source == "signature" {
		dt.Edition = readEdition(osReleasePath)
	}
	return dt
}

func fileStamp(path string) string {
	if path == "" {
		return "none"
	}
	info, err := os.Stat(path)
	if err != nil {
		return "missing"
	}
	return fmt.Sprintf("%d-%d", info.ModTime().UnixNano(), info.Size())
}

func paletteStamp() string {
	return fileStamp(palettePath())
}

func desktopStamp() string {
	paths := []string{
		fileStamp(shellPath()),
		fileStamp(themePath()),
		fileStamp(matugenPath()),
		fileStamp(palettePath()),
	}
	if hostPath := os.Getenv("LITHIC_PALETTE_JSON"); hostPath != "" {
		paths = append(paths, fileStamp(hostPath))
	}
	return strings.Join(paths, "|")
}

// watchPalette emits desktop theme and palette changes whenever any Ryoku
// configuration or colour file changes on disk.
func (h *Host) watchPalette() {
	last := desktopStamp()
	for range time.Tick(paletteTick) {
		stamp := desktopStamp()
		if stamp == last {
			continue
		}
		last = stamp
		if h.ctx == nil {
			continue
		}
		desktop := readDesktopTheme()
		runtime.EventsEmit(h.ctx, "desktop", desktop)
		if len(desktop.Palette) > 0 {
			runtime.EventsEmit(h.ctx, "palette", desktop.Palette)
		}
	}
}
