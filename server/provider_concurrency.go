package server

import (
	"encoding/json"
	"net/http"

	"github.com/Autumn-27/artex/agent"
)

// provider_concurrency stores a per-host cap on simultaneous in-flight LLM
// requests, as JSON {"<host>": <max>} where host is new URL(base_url).host
// (host:port when a port is explicit). All profiles on the same host share one
// pool, because a provider's concurrency limit is per account, not per profile.
const settingProviderConcurrency = "provider_concurrency"

// loadProviderConcurrency reads the setting and returns the host->max map (nil on
// absence/parse error; callers treat nil as "no limits").
func (s *Server) loadProviderConcurrency() map[string]int {
	v, ok, _ := s.m.pg.GetSetting(settingProviderConcurrency)
	if !ok || v == "" {
		return nil
	}
	var m map[string]int
	if json.Unmarshal([]byte(v), &m) != nil {
		return nil
	}
	return m
}

// applyProviderConcurrency pushes the stored limits into the process-wide
// per-host semaphore. Called at startup and after every save.
func (s *Server) applyProviderConcurrency() {
	agent.SetHostConcurrency(s.loadProviderConcurrency())
}

func (s *Server) getProviderConcurrency(w http.ResponseWriter, r *http.Request) {
	m := s.loadProviderConcurrency()
	if m == nil {
		m = map[string]int{}
	}
	writeJSON(w, 200, map[string]any{"limits": m})
}

func (s *Server) putProviderConcurrency(w http.ResponseWriter, r *http.Request) {
	if s.pg(w) == nil {
		return
	}
	var body struct {
		Limits map[string]int `json:"limits"`
	}
	if err := decode(r, &body); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	clean := map[string]int{}
	for host, n := range body.Limits {
		if host == "" || n <= 0 {
			continue // 0/negative = unlimited => simply omit
		}
		clean[host] = n
	}
	raw, _ := json.Marshal(clean)
	if err := s.m.pg.SetSetting(settingProviderConcurrency, string(raw)); err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	s.applyProviderConcurrency()
	writeJSON(w, 200, map[string]any{"limits": clean})
}
