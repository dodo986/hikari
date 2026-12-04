package main

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"hikari/internal/opti"
)

func TestOptiIPCEndToEndDemo(t *testing.T) {
	d, client := startDemoDaemon(t)
	_ = d

	var detect struct {
		GPUs []opti.GPU `json:"gpus"`
	}
	if err := client.Call("opti.detect", nil, &detect); err != nil {
		t.Fatal(err)
	}
	if len(detect.GPUs) != 1 || !detect.GPUs[0].Primary {
		t.Fatalf("detect: %+v", detect.GPUs)
	}

	var st opti.Status
	if err := client.Call("opti.status", map[string]any{"store": "epic", "id": "demo-epic-1"}, &st); err != nil {
		t.Fatal(err)
	}
	if st.Installed {
		t.Fatalf("should start uninstalled: %+v", st)
	}

	var rel struct {
		Releases []opti.Release `json:"releases"`
	}
	if err := client.Call("opti.releases", nil, &rel); err != nil {
		t.Fatal(err)
	}
	if len(rel.Releases) == 0 || rel.Releases[0].Tag != "v0.6.9" {
		t.Fatalf("releases: %+v", rel.Releases)
	}

	var res map[string]any
	if err := client.Call("opti.install", map[string]any{
		"store": "epic", "id": "demo-epic-1", "tag": "v0.6.9",
	}, &res); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if err := client.Call("opti.status", map[string]any{"store": "epic", "id": "demo-epic-1"}, &st); err != nil {
			t.Fatal(err)
		}
		if st.Installed {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !st.Installed || st.Version != "v0.6.9" || st.InjectionDLL != "dxgi.dll" {
		t.Fatalf("install did not land: %+v", st)
	}

	if err := client.Call("opti.uninstall", map[string]any{"store": "epic", "id": "demo-epic-1"}, nil); err != nil {
		t.Fatal(err)
	}
	if err := client.Call("opti.status", map[string]any{"store": "epic", "id": "demo-epic-1"}, &st); err != nil {
		t.Fatal(err)
	}
	if st.Installed {
		t.Fatalf("uninstall did not clear: %+v", st)
	}

	err := client.Call("opti.uninstall", map[string]any{"store": "epic", "id": "demo-epic-1"}, nil)
	if err == nil {
		t.Fatal("uninstall of an uninstalled game must fail")
	}
}

// failingOpti stands in for a download or install that goes wrong after the
// RPC has already returned its job id.
type failingOpti struct {
	opti.Manager
	err error
}

func (f failingOpti) Install(ctx context.Context, opts opti.InstallOptions, progress func(opti.Progress)) error {
	return f.err
}

// Regression: a failed install published opti.progress with phase "error" but
// no reason, so the panel could not say what went wrong; the only record was
// the daemon log. The final event must carry the error text for the game.
func TestOptiInstallFailurePublishesTheReason(t *testing.T) {
	d, client := startDemoDaemon(t)
	d.opti = failingOpti{Manager: d.opti, err: errors.New("github release v0.0.0-does-not-exist: status 404")}

	if err := client.Subscribe("opti.progress"); err != nil {
		t.Fatal(err)
	}
	var res map[string]any
	if err := client.Call("opti.install", map[string]any{
		"store": "epic", "id": "demo-epic-1", "tag": "v0.0.0-does-not-exist",
	}, &res); err != nil {
		t.Fatal(err)
	}

	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		params, err := client.AwaitEvent("opti.progress", deadline.Sub(time.Now()))
		if err != nil {
			break
		}
		var p struct {
			Phase string `json:"phase"`
			Done  bool   `json:"done"`
			Error string `json:"error"`
			Store string `json:"store"`
			ID    string `json:"id"`
		}
		if json.Unmarshal(params, &p) != nil || !p.Done || p.Phase != "error" {
			continue
		}
		if !strings.Contains(p.Error, "404") {
			t.Fatalf("error event carries no reason: %+v", p)
		}
		if p.Store != "epic" || p.ID != "demo-epic-1" {
			t.Fatalf("error event lost the game key: %+v", p)
		}
		return
	}
	t.Fatal("no error event arrived for the failed install")
}
