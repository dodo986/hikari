package engine

import (
	"context"
	"os"
	"os/exec"
	"testing"
	"time"
)

func TestRunnerEndsWhenEngineExitsDespiteDetachedChild(t *testing.T) {
	if _, err := exec.LookPath("setsid"); err != nil {
		t.Skip("setsid is needed to detach a grandchild")
	}
	dir := t.TempDir()
	bin := writeScript(t, dir, "daemonizing", `
setsid sleep 30 &
echo started
exit 0
`)
	r := testRunner()
	var lines []string
	start := time.Now()
	res := r.Run(context.Background(), bin, nil, RunOptions{
		OnLine: func(l string) { lines = append(lines, l) },
	})
	elapsed := time.Since(start)
	if elapsed > 5*time.Second {
		t.Fatalf("run waited for the detached child: %v", elapsed)
	}
	if res.Err != nil || res.ExitCode != 0 {
		t.Fatalf("result: %+v", res)
	}
	if res.Stdout == "" || len(lines) != 1 || lines[0] != "started" {
		t.Fatalf("output before exit was lost: stdout=%q lines=%q", res.Stdout, lines)
	}
}

// Run stops draining after a short grace period when a detached child keeps
// the pipes open. The readers must be released, not left blocked on a pipe
// nobody will ever close: repeated launches would otherwise exhaust the
// daemon's descriptors.
func TestRunnerReleasesThePipesOfADetachedChild(t *testing.T) {
	if _, err := exec.LookPath("setsid"); err != nil {
		t.Skip("setsid is needed to detach a grandchild")
	}
	fdCount := func() int {
		entries, err := os.ReadDir("/proc/self/fd")
		if err != nil {
			t.Skip("/proc/self/fd is unavailable")
		}
		return len(entries)
	}
	dir := t.TempDir()
	bin := writeScript(t, dir, "daemonizing", `
setsid sleep 30 &
echo started
exit 0
`)
	before := fdCount()
	for i := 0; i < 3; i++ {
		res := testRunner().Run(context.Background(), bin, nil, RunOptions{})
		if res.Err != nil {
			t.Fatalf("run %d: %v", i, res.Err)
		}
	}
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && fdCount() > before+2 {
		time.Sleep(20 * time.Millisecond)
	}
	if got := fdCount(); got > before+2 {
		t.Fatalf("pipe descriptors leaked: before=%d after=%d", before, got)
	}
}
