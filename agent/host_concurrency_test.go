package agent

import (
	"testing"
	"time"
)

func TestHostConcurrencyBounds(t *testing.T) {
	SetHostConcurrency(map[string]int{"h": 2})
	r1 := acquireHost("h")
	r2 := acquireHost("h")

	done := make(chan struct{})
	go func() { rel := acquireHost("h"); rel(); close(done) }()

	select {
	case <-done:
		t.Fatal("3rd acquire did not block at limit 2")
	case <-time.After(50 * time.Millisecond):
	}

	r1() // free a slot -> the blocked acquire proceeds
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("3rd acquire did not proceed after release")
	}
	r2()

	// unlimited host (no limit set) never blocks.
	SetHostConcurrency(nil)
	acquireHost("x")()
}
