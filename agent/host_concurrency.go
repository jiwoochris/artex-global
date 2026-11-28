package agent

import (
	"io"
	"sync"
)

// Per-provider (host) concurrency cap, shared across EVERY provider instance in
// the process. A provider's account limit is per account, not per profile, so all
// profiles that hit the same host (e.g. several profiles on one API host) share one slot pool.
// Limit 0 / absent = unlimited. Values come from the provider_concurrency setting;
// the key is req.URL.Host (host:port when a port is explicit), matching the UI's
// new URL(base_url).host.
var hostConc = struct {
	sync.Mutex
	lim map[string]int           // host -> max in-flight (0 = unlimited)
	sem map[string]chan struct{} // host -> slot channel, lazily sized to lim[host]
}{lim: map[string]int{}, sem: map[string]chan struct{}{}}

// SetHostConcurrency replaces the per-host limits. Channels whose size no longer
// matches are dropped and rebuilt lazily on the next acquire.
// ponytail: a limit change may briefly allow old+new slots while in-flight requests
// drain the old channel; fine for a rarely-changed local cap.
func SetHostConcurrency(limits map[string]int) {
	hostConc.Lock()
	defer hostConc.Unlock()
	next := make(map[string]int, len(limits))
	for h, n := range limits {
		if n > 0 {
			next[h] = n
		}
	}
	hostConc.lim = next
	for h, ch := range hostConc.sem {
		if next[h] != cap(ch) {
			delete(hostConc.sem, h)
		}
	}
}

// acquireHost blocks until a slot for host is free, returning a release func.
// Unlimited hosts return a no-op release immediately.
func acquireHost(host string) func() {
	hostConc.Lock()
	n := hostConc.lim[host]
	if n <= 0 {
		hostConc.Unlock()
		return func() {}
	}
	ch := hostConc.sem[host]
	if ch == nil || cap(ch) != n {
		ch = make(chan struct{}, n)
		hostConc.sem[host] = ch
	}
	hostConc.Unlock()
	ch <- struct{}{} // blocks when the pool is full
	return func() { <-ch }
}

// releaseOnClose frees a concurrency slot when the response body is closed, so a
// streaming (SSE) response holds its slot for the whole stream, not just until the
// headers arrive.
type releaseOnClose struct {
	rc  io.ReadCloser
	rel func() // sync.OnceFunc-wrapped
}

func (r *releaseOnClose) Read(p []byte) (int, error) { return r.rc.Read(p) }
func (r *releaseOnClose) Close() error {
	r.rel()
	return r.rc.Close()
}
