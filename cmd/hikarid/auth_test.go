package main

import (
	"encoding/json"
	"testing"
	"time"
)

// Signing in (or out) changes which games a store contributes, so the library has
// to be told with the session: otherwise a fresh login showed "Connected" while
// the library kept the games it had before the login until somebody pressed
// Refresh.
func TestLoginAndLogoutTellTheLibraryItChanged(t *testing.T) {
	_, client := startDemoDaemon(t)
	if err := client.Subscribe("auth.changed", "library.changed"); err != nil {
		t.Fatal(err)
	}

	await := func(step, event string) {
		t.Helper()
		params, err := client.AwaitEvent(event, 3*time.Second)
		if err != nil {
			t.Fatalf("%s: %s never arrived: %v", step, event, err)
		}
		var body map[string]any
		if json.Unmarshal(params, &body) != nil {
			t.Fatalf("%s: %s carried unreadable params: %s", step, event, params)
		}
		if body["store"] != "epic" {
			t.Fatalf("%s: %s named store %v, want epic", step, event, body["store"])
		}
	}

	var login map[string]any
	if err := client.Call("auth.login", map[string]any{"store": "epic", "code": "demo-code"}, &login); err != nil {
		t.Fatal(err)
	}
	await("login", "auth.changed")
	await("login", "library.changed")

	if err := client.Call("auth.logout", map[string]any{"store": "epic"}, nil); err != nil {
		t.Fatal(err)
	}
	await("logout", "auth.changed")
	await("logout", "library.changed")
}
