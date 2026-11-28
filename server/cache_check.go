package server

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/Autumn-27/artex/agent"
	"github.com/Autumn-27/artex/db"
)

// CacheCheckCall is one of the two identical requests a cache check sends.
type CacheCheckCall struct {
	PromptTokens int   `json:"prompt_tokens"`
	CachedTokens int   `json:"cached_tokens"`
	LatencyMS    int64 `json:"latency_ms"`
}

// CacheCheckResult answers "does this profile get prompt-cache hits?". The second call
// repeats the first one's long prompt; Cached means it read part of it from the cache.
type CacheCheckResult struct {
	OK        bool             `json:"ok"`
	Cached    bool             `json:"cached"`
	HitPct    int              `json:"hit_pct"` // second call: cached / prompt tokens
	Provider  string           `json:"provider,omitempty"`
	Calls     []CacheCheckCall `json:"calls"`
	Error     string           `json:"error,omitempty"`
	CheckedAt string           `json:"checked_at"`
}

// cacheCheckPrompt is a long, fixed system prompt (~3k tokens, above every provider's
// minimum cacheable size) led by a per-check nonce, so the first call is a guaranteed
// miss and only the repeat can hit.
func cacheCheckPrompt(nonce string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Cache check %s. The reference notes below are fixed text used only to measure prompt caching.\n", nonce)
	for i := 1; i <= 120; i++ {
		fmt.Fprintf(&b, "Reference note %03d: a penetration test records the target scope, the request and response evidence, the asset it touched and the time it ran, so a later reviewer can repeat it.\n", i)
	}
	return b.String()
}

// profileCacheCheck sends the same long prompt twice through a profile (OpenAI chat
// completions format) and reports whether the repeat was served from the prompt cache.
// The result is stored on the profile so the LLM page can show it.
func (s *Server) profileCacheCheck(w http.ResponseWriter, r *http.Request) {
	pg := s.pg(w)
	if pg == nil {
		return
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeErr(w, 400, "bad profile id")
		return
	}
	p, err := pg.ProfileByID(id)
	if err != nil || p == nil {
		writeErr(w, 404, "profile not found")
		return
	}
	if p.Format != "openai" {
		writeErr(w, 400, "cache check supports OpenAI chat-completions profiles only")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Minute)
	defer cancel()
	result := runCacheCheck(ctx, p)
	if b, merr := json.Marshal(result); merr == nil {
		_ = pg.SetProfileCacheCheck(id, string(b))
	}
	writeJSON(w, 200, result)
}

func runCacheCheck(ctx context.Context, p *db.LLMProfile) CacheCheckResult {
	result := CacheCheckResult{CheckedAt: time.Now().UTC().Format(time.RFC3339)}
	fail := func(format string, args ...any) CacheCheckResult {
		result.Error = fmt.Sprintf(format, args...)
		return result
	}
	if p.APIKey == "" {
		return fail("profile has no API key")
	}
	base := strings.TrimRight(strings.TrimSpace(p.BaseURL), "/")
	if base == "" {
		base = "https://api.openai.com/v1"
	}
	endpoint := base + "/chat/completions"
	host := ""
	if u, err := url.Parse(base); err == nil {
		host = strings.ToLower(u.Hostname())
	}
	openRouter := host == "openrouter.ai" || strings.HasSuffix(host, ".openrouter.ai")

	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	if proxy := strings.TrimSpace(p.Proxy); proxy != "" {
		pu, err := url.Parse(proxy)
		if err != nil {
			return fail("invalid proxy: %v", err)
		}
		transport.Proxy = http.ProxyURL(pu)
	}
	client := &http.Client{Timeout: 90 * time.Second, Transport: transport}

	nonceBytes := make([]byte, 6)
	_, _ = rand.Read(nonceBytes)
	system := cacheCheckPrompt(hex.EncodeToString(nonceBytes))
	body := map[string]any{
		"model": p.Model,
		"messages": []map[string]string{
			{"role": "system", "content": system},
			{"role": "user", "content": "Reply with exactly: OK"},
		},
		"max_tokens":  16,
		"temperature": 0,
		"stream":      false,
	}
	if openRouter {
		body["usage"] = map[string]any{"include": true}
		if routing, err := agent.ParseProviderRouting(p.ProviderRouting); err == nil && routing != nil {
			body["provider"] = routing
		}
	}
	raw, _ := json.Marshal(body)

	for i := 0; i < 2; i++ {
		if i == 1 {
			// Give the provider a moment to finish writing the cache entry.
			select {
			case <-ctx.Done():
				return fail("cancelled")
			case <-time.After(2 * time.Second):
			}
		}
		call, provider, err := cacheCheckCall(ctx, client, endpoint, p, raw)
		if err != nil {
			return fail("call %d: %v", i+1, err)
		}
		result.Calls = append(result.Calls, call)
		if provider != "" {
			result.Provider = provider
		}
	}
	second := result.Calls[1]
	result.OK = true
	result.Cached = second.CachedTokens > 0
	if second.PromptTokens > 0 {
		result.HitPct = int(float64(second.CachedTokens) / float64(second.PromptTokens) * 100)
	}
	return result
}

func cacheCheckCall(ctx context.Context, client *http.Client, endpoint string, p *db.LLMProfile, raw []byte) (CacheCheckCall, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(raw))
	if err != nil {
		return CacheCheckCall{}, "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+p.APIKey)
	if key := strings.TrimSpace(p.SessionHeaderKey); key != "" {
		// Same session id on both calls: session-keyed gateways route them together.
		req.Header.Set(key, "cache-check-"+strconv.FormatInt(p.ID, 10))
	}
	start := time.Now()
	resp, err := client.Do(req)
	if err != nil {
		return CacheCheckCall{}, "", err
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return CacheCheckCall{}, "", err
	}
	if resp.StatusCode != http.StatusOK {
		return CacheCheckCall{}, "", fmt.Errorf("HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(payload[:min(len(payload), 300)])))
	}
	var parsed struct {
		Provider string `json:"provider"`
		Usage    struct {
			PromptTokens        int `json:"prompt_tokens"`
			PromptTokensDetails struct {
				CachedTokens int `json:"cached_tokens"`
			} `json:"prompt_tokens_details"`
			// DeepSeek-style gateways report hits under their own names.
			PromptCacheHitTokens int `json:"prompt_cache_hit_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(payload, &parsed); err != nil {
		return CacheCheckCall{}, "", fmt.Errorf("unexpected response: %w", err)
	}
	cached := parsed.Usage.PromptTokensDetails.CachedTokens
	if cached == 0 {
		cached = parsed.Usage.PromptCacheHitTokens
	}
	return CacheCheckCall{
		PromptTokens: parsed.Usage.PromptTokens,
		CachedTokens: cached,
		LatencyMS:    time.Since(start).Milliseconds(),
	}, parsed.Provider, nil
}
