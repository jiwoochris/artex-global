package server

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/Autumn-27/artex/db"
)

func TestRunCacheCheckReportsSecondCallHit(t *testing.T) {
	var mu sync.Mutex
	var bodies []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer k" {
			http.Error(w, "bad request", 400)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		mu.Lock()
		bodies = append(bodies, string(raw))
		n := len(bodies)
		mu.Unlock()
		cached := 0
		if n == 2 {
			cached = 2944
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"provider": "Cohere",
			"usage": map[string]any{
				"prompt_tokens":         3000,
				"prompt_tokens_details": map[string]any{"cached_tokens": cached},
			},
		})
	}))
	defer srv.Close()

	got := runCacheCheck(context.Background(), &db.LLMProfile{ID: 7, Format: "openai", Model: "m", BaseURL: srv.URL + "/v1", APIKey: "k"})
	if !got.OK || !got.Cached || got.HitPct != 98 || got.Provider != "Cohere" || len(got.Calls) != 2 {
		t.Fatalf("unexpected result: %+v", got)
	}
	if got.Calls[0].CachedTokens != 0 || got.Calls[1].CachedTokens != 2944 {
		t.Fatalf("calls: %+v", got.Calls)
	}
	if bodies[0] != bodies[1] {
		t.Fatal("both calls must send the identical prompt, or the second cannot hit the cache")
	}
}

func TestRunCacheCheckWithoutKeyFails(t *testing.T) {
	got := runCacheCheck(context.Background(), &db.LLMProfile{Format: "openai", Model: "m"})
	if got.OK || got.Error == "" {
		t.Fatalf("want an error without an API key, got %+v", got)
	}
}
