package server

import (
	"strings"
	"testing"
)

// orderQueuedTasks must keep the exact admission order used by concurrency
// reconciliation: queued_at first, creation time when queued_at is missing, then id.
func TestOrderQueuedTasksAdmissionOrder(t *testing.T) {
	const sec = int64(1e9)
	list := []*Task{
		{ID: "10", CreatedAt: 100, Status: "created", Queued: true, QueuedAt: 300 * sec},
		{ID: "11", CreatedAt: 100, Status: "running"},                                     // not queued
		{ID: "12", CreatedAt: 100, Status: "done", Queued: true, QueuedAt: 50 * sec},      // terminal: skipped
		{ID: "13", CreatedAt: 200, Status: "created", Queued: true},                       // no queued_at: uses created 200s
		{ID: "9", CreatedAt: 200, Status: "created", Queued: true},                        // same time as 13: lower id first
		{ID: "14", CreatedAt: 100, Status: "paused", Queued: true, QueuedAt: 100*sec + 1}, // earliest queued_at
	}
	got := make([]string, 0, len(list))
	for _, entry := range orderQueuedTasks(list) {
		got = append(got, entry.task.ID)
	}
	if want := "14,9,13,10"; strings.Join(got, ",") != want {
		t.Fatalf("queue order = %s, want %s", strings.Join(got, ","), want)
	}
}

func TestQueuedAtUnix(t *testing.T) {
	if got := queuedAtUnix(taskLifecycleState{Queued: true, QueuedAt: 1_700_000_000_123_456_789}); got != 1_700_000_000 {
		t.Fatalf("queuedAtUnix = %d", got)
	}
	if got := queuedAtUnix(taskLifecycleState{Queued: false, QueuedAt: 5}); got != 0 {
		t.Fatalf("not queued should be 0, got %d", got)
	}
}
