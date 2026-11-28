package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"hikari/internal/api"
	"hikari/internal/config"
	"hikari/internal/library"
	"hikari/internal/mods"
)

type modsGameView struct {
	mods.Game
	Store  string `json:"store,omitempty"`
	GameID string `json:"game_id,omitempty"`
}

// refreshModsSettings applies a settings.toml edit without a daemon restart.
func (d *daemon) refreshModsSettings() {
	info, err := os.Stat(d.paths.Settings)
	if err != nil {
		return
	}
	d.modsMu.Lock()
	stale := !info.ModTime().Equal(d.modsSettingsAt)
	d.modsMu.Unlock()
	if !stale {
		return
	}
	settings, err := config.LoadSettings(d.paths)
	if err != nil {
		d.log.Warn("mods: settings.toml could not be re-read", "err", err)
		return
	}
	d.mods.ApplySettings(settings.Mods.Python, settings.Mods.Filegraph)
	d.modsMu.Lock()
	d.modsSettingsAt = info.ModTime()
	d.modsMu.Unlock()
}

func (d *daemon) registerMods(srv *api.Server) {
	load := func(c context.Context) {
		d.refreshModsSettings()
		d.ensureBackend(c, srv)
	}
	// The setup handler must not trigger the automatic setup it implements.
	loadOnly := func() { d.refreshModsSettings() }
	srv.Register("mods.status", func(c context.Context, params json.RawMessage) (any, error) {
		load(c)
		status := d.mods.Status(c)
		d.modsMu.Lock()
		settingUp := d.modsJob == "setting up"
		d.modsMu.Unlock()
		if settingUp && !status.Available {
			status.Reason = "installing the Python packages the backend needs; this takes a minute the first time"
		}
		return status, nil
	})
	srv.Register("mods.games", func(c context.Context, params json.RawMessage) (any, error) {
		load(c)
		games, err := d.mods.Games(c)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"games": d.annotateModsGames(c, games)}, nil
	})
	srv.Register("mods.setup", func(c context.Context, params json.RawMessage) (any, error) {
		loadOnly()
		return d.startModsJob(c, srv, "", "setting up", func(ctx context.Context, sink mods.Sink) (string, error) {
			return "", d.mods.Setup(ctx, sink)
		})
	})
	srv.Register("mods.deploy", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, profile?}")
		}
		load(c)
		return d.startModsJob(c, srv, p.Game, "deploying", func(ctx context.Context, sink mods.Sink) (string, error) {
			return "", d.mods.Deploy(ctx, p.Game, p.Profile, sink)
		})
	})
	srv.Register("mods.restore", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game string `json:"game"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game}")
		}
		load(c)
		return d.startModsJob(c, srv, p.Game, "restoring", func(ctx context.Context, sink mods.Sink) (string, error) {
			return "", d.mods.Restore(ctx, p.Game, sink)
		})
	})
	srv.Register("mods.nexus", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Action string `json:"action"`
			Key    string `json:"key"`
		}
		_ = json.Unmarshal(params, &p)
		load(c)
		stored, err := d.mods.Nexus(c, p.Action, p.Key)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"stored": stored}, nil
	})
	srv.Register("mods.cancel", func(c context.Context, params json.RawMessage) (any, error) {
		d.modsMu.Lock()
		cancel := d.modsCancel
		d.modsMu.Unlock()
		if cancel == nil {
			return nil, api.Errorf(api.CodeNotFound, "no mods job is running")
		}
		cancel()
		return map[string]any{"canceled": true}, nil
	})
	srv.Register("mods.account", func(c context.Context, params json.RawMessage) (any, error) {
		load(c)
		return d.mods.Account(c)
	})
	srv.Register("mods.login", func(c context.Context, params json.RawMessage) (any, error) {
		load(c)
		return d.startModsJob(c, srv, "", "signing in", func(ctx context.Context, sink mods.Sink) (string, error) {
			_, err := d.mods.Login(ctx, sink)
			return "", err
		})
	})
	srv.Register("mods.logout", func(c context.Context, params json.RawMessage) (any, error) {
		load(c)
		if err := d.mods.Logout(c); err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"stored": false}, nil
	})

	srv.Register("mods.browse", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game  string `json:"game"`
			Query string `json:"query"`
			Sort  string `json:"sort"`
			Page  int    `json:"page"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, query?, sort?, page?}")
		}
		load(c)
		return d.mods.Browse(c, p.Game, p.Query, p.Sort, p.Page)
	})

	srv.Register("mods.files", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game  string `json:"game"`
			ModID int    `json:"mod_id"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" || p.ModID <= 0 {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, mod_id}")
		}
		load(c)
		mod, files, err := d.mods.Files(c, p.Game, p.ModID)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"mod": mod, "files": files}, nil
	})

	srv.Register("mods.toggle", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
			Name    string `json:"name"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" || p.Name == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, name, profile?}")
		}
		load(c)
		enabled, err := d.mods.Toggle(c, p.Game, p.Profile, p.Name)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"name": p.Name, "enabled": enabled}, nil
	})
	srv.Register("mods.remove", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
			Name    string `json:"name"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" || p.Name == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, name, profile?}")
		}
		load(c)
		return d.startModsJob(c, srv, p.Game, "removing", func(ctx context.Context, sink mods.Sink) (string, error) {
			return "", d.mods.Remove(ctx, p.Game, p.Profile, p.Name, sink)
		})
	})
	srv.Register("mods.configure", func(c context.Context, params json.RawMessage) (any, error) {
		var p mods.ConfigureRequest
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" || p.Path == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, path, staging?, prefix?}")
		}
		load(c)
		done, err := d.mods.Configure(c, p)
		if err != nil {
			return nil, modsError(err)
		}
		d.log.Info("mods: game configured", "game", done.Game, "path", done.GamePath, "staging", done.Staging)
		return done, nil
	})

	srv.Register("mods.updates", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, profile?}")
		}
		load(c)
		updates, err := d.mods.Updates(c, p.Game, p.Profile)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"updates": updates}, nil
	})

	srv.Register("mods.update", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
			Name    string `json:"name"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" || p.Name == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, name, profile?}")
		}
		load(c)
		return d.startModsJob(c, srv, p.Game, "updating", func(ctx context.Context, sink mods.Sink) (string, error) {
			result, err := d.mods.Update(ctx, p.Game, p.Profile, p.Name, sink)
			if err != nil {
				return "", err
			}
			return result.Mod, nil
		})
	})

	srv.Register("mods.health", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
			Network bool   `json:"network"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, profile?, network?}")
		}
		load(c)
		findings, err := d.mods.Health(c, p.Game, p.Profile, p.Network)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"findings": findings, "broken": mods.Broken(findings)}, nil
	})
	// Repair only redeploys when the health check says that is the fix.
	srv.Register("mods.repair", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, profile?}")
		}
		load(c)
		findings, err := d.mods.Health(c, p.Game, p.Profile, false)
		if err != nil {
			return nil, modsError(err)
		}
		if !mods.Fixable(findings) {
			return map[string]any{"job": "", "findings": findings,
				"detail": "nothing a redeploy would fix"}, nil
		}
		res, err := d.startModsJob(c, srv, p.Game, "repairing",
			func(ctx context.Context, sink mods.Sink) (string, error) {
				if err := d.mods.Deploy(ctx, p.Game, p.Profile, sink); err != nil {
					return "", err
				}
				after, err := d.mods.Health(ctx, p.Game, p.Profile, false)
				if err != nil {
					return "", err
				}
				if left := mods.Broken(after); left > 0 {
					sink.Log(fmt.Sprintf("deploy finished, %d problem(s) still need a person", left))
					return "", nil
				}
				sink.Log("deploy finished, every mod loader is in place")
				return "", nil
			})
		if err != nil {
			return nil, err
		}
		out := res.(map[string]any)
		out["findings"] = findings
		return out, nil
	})
	srv.Register("mods.overrides", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game string `json:"game"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game}")
		}
		load(c)
		overrides, err := d.mods.Overrides(c, p.Game)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"overrides": overrides}, nil
	})
	srv.Register("mods.missing", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, profile?}")
		}
		load(c)
		missing, err := d.mods.Missing(c, p.Game, p.Profile)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"missing": missing}, nil
	})
	// A free account installs from the browser; this says when it landed.
	srv.Register("mods.downloads", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game   string `json:"game"`
			ModID  int    `json:"mod_id"`
			FileID int    `json:"file_id"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" || p.ModID <= 0 {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, mod_id, file_id?}")
		}
		load(c)
		found, err := d.mods.Downloads(c, p.Game, p.ModID, p.FileID)
		if err != nil {
			return nil, modsError(err)
		}
		return map[string]any{"found": found}, nil
	})
	srv.Register("mods.installed", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, profile?}")
		}
		load(c)
		return d.mods.Installed(c, p.Game, p.Profile)
	})

	srv.Register("mods.install", func(c context.Context, params json.RawMessage) (any, error) {
		var p struct {
			Game    string `json:"game"`
			Profile string `json:"profile"`
			Archive string `json:"archive"`
			URL     string `json:"url"`
			Name    string `json:"name"`
			ModID   int    `json:"mod_id"`
			FileID  int    `json:"file_id"`
		}
		if err := json.Unmarshal(params, &p); err != nil || p.Game == "" {
			return nil, api.Errorf(api.CodeInvalidParams, "params must be {game, archive|url|mod_id+file_id, profile?, name?}")
		}
		phase := "installing"
		if p.URL != "" || p.ModID > 0 {
			phase = "downloading"
		}
		load(c)
		return d.startModsJob(c, srv, p.Game, phase, func(ctx context.Context, sink mods.Sink) (string, error) {
			name, err := d.mods.Install(ctx, mods.InstallRequest{
				Game: p.Game, Profile: p.Profile, Archive: p.Archive, URL: p.URL,
				Name: p.Name, ModID: p.ModID, FileID: p.FileID,
			}, sink)
			if err != nil {
				return "", err
			}
			return name, d.deployAfterInstall(ctx, sink, p.Game, p.Profile)
		})
	})
}

// deployAfterInstall applies a profile that is already deployed, so a mod just
// installed is live when the game starts. The backend's own update path does the
// same; install did not, and the window still said "Deployed", so a freshly
// installed mod sat in staging while the game ran without it until somebody
// pressed Deploy again. A profile that was never deployed is left to that first
// Deploy press.
func (d *daemon) deployAfterInstall(ctx context.Context, sink mods.Sink, game, profile string) error {
	games, err := d.mods.Games(ctx)
	if err != nil {
		return err
	}
	for _, g := range games {
		if g.ID != game && g.Name != game {
			continue
		}
		if !g.DeployActive || g.DeployedProfile == "" {
			return nil
		}
		if profile != "" && profile != g.DeployedProfile {
			return nil
		}
		sink.Log(fmt.Sprintf("deploying %s so the change is live", g.DeployedProfile))
		return d.mods.Deploy(ctx, game, g.DeployedProfile, sink)
	}
	return nil
}

// ensureBackend runs the one-time Python package install on a fresh machine, so
// opening the Mods page does not stop at "run hikari mods setup".
func (d *daemon) ensureBackend(c context.Context, srv *api.Server) {
	status := d.mods.Status(c)
	if status.Available || status.Reason == "" {
		return
	}
	d.modsMu.Lock()
	if d.modsSetupTried || d.modsJob != "" {
		d.modsMu.Unlock()
		return
	}
	d.modsSetupTried = true
	d.modsMu.Unlock()
	d.log.Info("mods: installing the backend packages", "reason", status.Reason)
	go func() {
		ctx := context.WithoutCancel(c)
		_, err := d.startModsJob(ctx, srv, "", "setting up", func(job context.Context, sink mods.Sink) (string, error) {
			err := d.mods.Setup(job, sink)
			if err != nil {
				// Setup is asynchronous: startModsJob only reports a failure to
				// *start* the job, so a failed setup has to clear the guard here
				// or the Mods page stays unavailable until the daemon restarts.
				d.modsMu.Lock()
				d.modsSetupTried = false
				d.modsMu.Unlock()
			}
			return "", err
		})
		if err != nil {
			d.log.Warn("mods: cannot start the backend setup", "err", err)
			d.modsMu.Lock()
			d.modsSetupTried = false
			d.modsMu.Unlock()
		}
	}()
}

func (d *daemon) startModsJob(
	c context.Context, srv *api.Server, game, phase string,
	work func(ctx context.Context, sink mods.Sink) (string, error),
) (any, error) {
	d.modsMu.Lock()
	if running := d.modsJob; running != "" {
		d.modsMu.Unlock()
		return nil, api.Errorf(api.CodeBusy, "a mods job (%s) is already running", running)
	}
	// Mods jobs write to game folders and the staging tree. They must outlive
	// the RPC connection that started them: net/http cancels the request
	// context as soon as the window closes or reloads. d.baseCtx lives as long
	// as the daemon; mods.cancel is the only way to stop a job early.
	base := d.baseCtx
	if base == nil {
		base = context.Background()
	}
	ctx, cancel := context.WithCancel(base)
	job := fmt.Sprintf("mods-%d", time.Now().UnixNano())
	d.modsJob = phase
	d.modsCancel = cancel
	d.modsMu.Unlock()

	go func() {
		defer func() {
			cancel()
			d.modsMu.Lock()
			d.modsJob = ""
			d.modsCancel = nil
			d.modsMu.Unlock()
		}()
		sink := mods.Sink{
			Log: func(line string) {
				srv.Publish("mods.log", map[string]any{"job": job, "game": game, "line": line})
			},
			AuthURL: func(url string) {
				srv.Publish("mods.auth_url", map[string]any{"job": job, "url": url})
			},
			Progress: func(p mods.Progress) {
				srv.Publish("mods.progress", map[string]any{
					"job": job, "game": game, "phase": phase,
					"current": p.Current, "total": p.Total, "message": p.Message,
				})
			},
		}
		mod, err := work(ctx, sink)
		event := map[string]any{"job": job, "game": game, "ok": err == nil}
		if mod != "" {
			event["mod"] = mod
		}
		if err != nil {
			event["error"] = modsJobError(err)
			d.log.Error("mods job failed", "phase", phase, "game", game, "err", err)
		}
		srv.Publish("mods.done", event)
	}()
	return map[string]any{"job": job}, nil
}

func (d *daemon) annotateModsGames(ctx context.Context, games []mods.Game) []modsGameView {
	known, err := d.library.List(ctx, "", true)
	if err != nil {
		d.log.Warn("mods: cannot match games against the library", "err", err)
	}
	views := make([]modsGameView, 0, len(games))
	for _, game := range games {
		view := modsGameView{Game: game}
		if match, ok := matchLibraryGame(known, game); ok {
			view.Store = match.Store
			view.GameID = match.ID
		}
		views = append(views, view)
	}
	return views
}

// modsKeyFor finds the Amethyst handler for a library game, so launching can
// pick up that game's Wine DLL overrides.
func (d *daemon) modsKeyFor(ctx context.Context, g library.Game) string {
	games, err := d.mods.Games(ctx)
	if err != nil {
		d.log.Debug("mods: no handlers for launch overrides", "err", err)
		return ""
	}
	for _, game := range games {
		if match, ok := matchLibraryGame([]library.Game{g}, game); ok && match.ID == g.ID {
			return game.ID
		}
	}
	return ""
}

// modOverrides asks the mods backend which DLLs the game's mods need forced to
// native under Wine. An unreachable backend just means no overrides.
func (d *daemon) modOverrides(ctx context.Context, g library.Game) map[string]string {
	key := d.modsKeyFor(ctx, g)
	if key == "" {
		return nil
	}
	overrides, err := d.mods.Overrides(ctx, key)
	if err != nil {
		d.log.Debug("mods: no DLL overrides for launch", "game", g.Key(), "err", err)
		return nil
	}
	if len(overrides) > 0 {
		d.log.Info("mods: launch DLL overrides", "game", g.Key(), "overrides", overrides)
	}
	return overrides
}

// Amethyst's handler and Hikari's library entry have no shared id, so the join
// is Steam app id first, then install path, then title.
func matchLibraryGame(known []library.Game, target mods.Game) (library.Game, bool) {
	installed := make([]library.Game, 0, len(known))
	for _, game := range known {
		if game.Installed {
			installed = append(installed, game)
		}
	}
	if target.SteamAppID != "" {
		for _, game := range installed {
			if game.Store == library.StoreSteam && game.ID == target.SteamAppID {
				return game, true
			}
		}
	}
	if target.Path != "" {
		wanted := filepath.Clean(target.Path)
		for _, game := range installed {
			if game.InstallPath != "" && filepath.Clean(game.InstallPath) == wanted {
				return game, true
			}
		}
	}
	for _, game := range installed {
		if strings.EqualFold(game.Title, target.Name) {
			return game, true
		}
	}
	return library.Game{}, false
}

func modsJobError(err error) string {
	if errors.Is(err, context.Canceled) {
		return "the job was cancelled"
	}
	return err.Error()
}

func modsError(err error) error {
	switch mods.KindOf(err) {
	case mods.KindUsage:
		return api.Errorf(api.CodeInvalidParams, "%s", err)
	case mods.KindNotFound:
		return api.Errorf(api.CodeNotFound, "%s", err)
	case mods.KindUnsupported:
		return api.Errorf(api.CodeUnsupported, "%s", err)
	case mods.KindConfig, mods.KindUnavailable, mods.KindUnconfigured:
		return api.Errorf(api.CodeNotAvailable, "%s", err)
	}
	if errors.Is(err, context.Canceled) {
		return api.Errorf(api.CodeNotAvailable, "the mods job was cancelled")
	}
	return api.Errorf(api.CodeInternal, "%s", err)
}
