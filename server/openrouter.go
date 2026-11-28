package server

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/Autumn-27/artex/agent"
)

// normalizeProviderRouting validates a profile's OpenRouter "provider" object and stores
// it compact; "" (or an empty object) clears routing.
func normalizeProviderRouting(raw string) (string, error) {
	routing, err := agent.ParseProviderRouting(raw)
	if err != nil || routing == nil {
		return "", err
	}
	b, err := json.Marshal(routing)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// setProfileProviderRouting changes only a profile's OpenRouter provider routing — the
// quick provider pick on the LLM list card — without resending the whole profile.
func (s *Server) setProfileProviderRouting(w http.ResponseWriter, r *http.Request) {
	pg := s.pg(w)
	if pg == nil {
		return
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeErr(w, 400, "bad profile id")
		return
	}
	var body struct {
		ProviderRouting string `json:"provider_routing"`
	}
	if err := decode(r, &body); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	routing, err := normalizeProviderRouting(body.ProviderRouting)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if err := pg.SetProfileProviderRouting(id, routing); err != nil {
		writeErr(w, 404, err.Error())
		return
	}
	// Same hot-apply as a full profile save: tasks pinned to it rebuild their provider.
	s.invalidateProfileAgents()
	s.reapplyActiveProfile()
	writeJSON(w, 200, map[string]any{"id": id, "provider_routing": routing})
}

// openRouterModelID is "author/slug" with an optional ":variant" (e.g. ":free"). The
// strict pattern keeps the value safe to place in the upstream URL path.
var openRouterModelID = regexp.MustCompile(`^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+(:[A-Za-z0-9._-]+)?$`)

// OpenRouterEndpoint is one provider serving a model, as the LLM page shows it.
type OpenRouterEndpoint struct {
	Tag                 string   `json:"tag"` // value for provider.order/only, e.g. "deepinfra/fp8"
	ProviderName        string   `json:"provider_name"`
	Quantization        string   `json:"quantization,omitempty"`
	ContextLength       int64    `json:"context_length,omitempty"`
	MaxCompletionTokens int64    `json:"max_completion_tokens,omitempty"`
	PromptPrice         string   `json:"prompt_price,omitempty"`     // USD per token
	CompletionPrice     string   `json:"completion_price,omitempty"` // USD per token
	Status              int      `json:"status"`                     // 0 = available
	UptimeLast30m       *float64 `json:"uptime_last_30m,omitempty"`
}

var openRouterHTTP = &http.Client{Timeout: 20 * time.Second}

// openRouterEndpoints lists the providers serving one model, from OpenRouter's public
// GET /api/v1/models/{author}/{slug}/endpoints. No API key is sent.
func (s *Server) openRouterEndpoints(w http.ResponseWriter, r *http.Request) {
	model := strings.TrimSpace(r.URL.Query().Get("model"))
	if !openRouterModelID.MatchString(model) {
		writeErr(w, 400, "model must look like author/slug")
		return
	}
	endpoints, err := fetchOpenRouterEndpoints(r.Context(), model)
	if err != nil && strings.Contains(model, ":") {
		// Variant ids (":free", ":batch") may not have their own endpoints listing.
		endpoints, err = fetchOpenRouterEndpoints(r.Context(), model[:strings.Index(model, ":")])
	}
	if err != nil {
		writeErr(w, 502, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"model": model, "endpoints": endpoints})
}

func fetchOpenRouterEndpoints(ctx context.Context, model string) ([]OpenRouterEndpoint, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://openrouter.ai/api/v1/models/"+model+"/endpoints", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := openRouterHTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("openrouter: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, fmt.Errorf("openrouter: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("openrouter: HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body[:min(len(body), 300)])))
	}
	var parsed struct {
		Data struct {
			Endpoints []struct {
				Tag                 string   `json:"tag"`
				ProviderName        string   `json:"provider_name"`
				Quantization        string   `json:"quantization"`
				ContextLength       int64    `json:"context_length"`
				MaxCompletionTokens int64    `json:"max_completion_tokens"`
				Status              int      `json:"status"`
				UptimeLast30m       *float64 `json:"uptime_last_30m"`
				Pricing             struct {
					Prompt     string `json:"prompt"`
					Completion string `json:"completion"`
				} `json:"pricing"`
			} `json:"endpoints"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("openrouter: unexpected response: %w", err)
	}
	out := make([]OpenRouterEndpoint, 0, len(parsed.Data.Endpoints))
	for _, e := range parsed.Data.Endpoints {
		if e.Tag == "" {
			continue
		}
		out = append(out, OpenRouterEndpoint{
			Tag: e.Tag, ProviderName: e.ProviderName, Quantization: e.Quantization,
			ContextLength: e.ContextLength, MaxCompletionTokens: e.MaxCompletionTokens,
			PromptPrice: e.Pricing.Prompt, CompletionPrice: e.Pricing.Completion,
			Status: e.Status, UptimeLast30m: e.UptimeLast30m,
		})
	}
	return out, nil
}
