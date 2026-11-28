package agent

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"testing"
)

func TestPatchProviderRequestAnthropicInjectsCacheControl(t *testing.T) {
	raw := []byte(`{"model":"claude-haiku-5-5","messages":[{"role":"user","content":"hi"}]}`)
	req, err := http.NewRequest(http.MethodPost, "https://api.anthropic.com/v1/messages", bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	patchProviderRequest(req, nil)
	got, err := io.ReadAll(req.Body)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(got, &m); err != nil {
		t.Fatal(err)
	}
	cc, _ := m["cache_control"].(map[string]any)
	if cc["type"] != "ephemeral" {
		t.Fatalf("expected cache_control.type=ephemeral, got %v", m["cache_control"])
	}
}

func TestPatchProviderRequestVeniceAPIInjectsParamsAndUA(t *testing.T) {
	raw := []byte(`{"model":"venice-uncensored-1-2","messages":[{"role":"user","content":"hi"}]}`)
	req, err := http.NewRequest(http.MethodPost, "https://api.venice.ai/api/v1/chat/completions", bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	patchProviderRequest(req, nil)
	if req.Header.Get("User-Agent") == "" {
		t.Fatalf("expected non-empty User-Agent for api.venice.ai")
	}
	got, err := io.ReadAll(req.Body)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(got, &m); err != nil {
		t.Fatal(err)
	}
	vp, _ := m["venice_parameters"].(map[string]any)
	if vp["include_venice_system_prompt"] != false {
		t.Fatalf("expected venice_parameters.include_venice_system_prompt=false, got %v", m["venice_parameters"])
	}
}

func TestPatchProviderRequestOpenRouterInjectsProviderRouting(t *testing.T) {
	routing, err := ParseProviderRouting(`{"order":["deepinfra/fp8"],"allow_fallbacks":false}`)
	if err != nil {
		t.Fatal(err)
	}
	raw := []byte(`{"model":"xiaomi/mimo-v2.6-flash","messages":[{"role":"user","content":"hi"}]}`)
	req, err := http.NewRequest(http.MethodPost, "https://openrouter.ai/api/v1/chat/completions", bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	patchProviderRequest(req, routing)
	got, _ := io.ReadAll(req.Body)
	var m map[string]any
	if err := json.Unmarshal(got, &m); err != nil {
		t.Fatal(err)
	}
	p, _ := m["provider"].(map[string]any)
	order, _ := p["order"].([]any)
	if len(order) != 1 || order[0] != "deepinfra/fp8" || p["allow_fallbacks"] != false {
		t.Fatalf("provider not injected as configured: %v", m["provider"])
	}
	if req.ContentLength != int64(len(got)) {
		t.Fatalf("content length %d does not match body %d", req.ContentLength, len(got))
	}
}

func TestPatchProviderRequestOpenRouterKeepsExplicitProviderAndSkipsOtherHosts(t *testing.T) {
	routing, _ := ParseProviderRouting(`{"only":["cohere/fp8"]}`)
	raw := []byte(`{"model":"m","provider":{"only":["venice/fp8"]}}`)
	req, _ := http.NewRequest(http.MethodPost, "https://openrouter.ai/api/v1/chat/completions", bytes.NewReader(raw))
	patchProviderRequest(req, routing)
	got, _ := io.ReadAll(req.Body)
	if !bytes.Contains(got, []byte(`venice/fp8`)) || bytes.Contains(got, []byte(`cohere/fp8`)) {
		t.Fatalf("an explicit provider object must be kept: %s", got)
	}
	other, _ := http.NewRequest(http.MethodPost, "https://api.z.ai/api/coding/paas/v4/chat/completions", bytes.NewReader([]byte(`{"model":"glm"}`)))
	patchProviderRequest(other, routing)
	body, _ := io.ReadAll(other.Body)
	if bytes.Contains(body, []byte(`provider`)) {
		t.Fatalf("routing must only reach openrouter.ai: %s", body)
	}
}

func TestParseProviderRouting(t *testing.T) {
	for _, raw := range []string{"", "  ", "{}"} {
		if r, err := ParseProviderRouting(raw); err != nil || r != nil {
			t.Fatalf("%q: want nil,nil got %v,%v", raw, r, err)
		}
	}
	for _, raw := range []string{"[]", "deepinfra", `"x"`, "{bad"} {
		if _, err := ParseProviderRouting(raw); err == nil {
			t.Fatalf("%q: want error", raw)
		}
	}
}

func TestPatchProviderRequestOpenRouterAlwaysAsksForUsage(t *testing.T) {
	raw := []byte(`{"model":"deepseek/deepseek-v4.1-flash-1017","messages":[]}`)
	req, _ := http.NewRequest(http.MethodPost, "https://openrouter.ai/api/v1/chat/completions", bytes.NewReader(raw))
	patchProviderRequest(req, nil) // no provider routing configured
	got, _ := io.ReadAll(req.Body)
	var m map[string]any
	if err := json.Unmarshal(got, &m); err != nil {
		t.Fatal(err)
	}
	if u, _ := m["usage"].(map[string]any); u["include"] != true {
		t.Fatalf("usage.include must be requested from openrouter: %s", got)
	}
	if _, has := m["provider"]; has {
		t.Fatalf("no provider object without routing: %s", got)
	}
}
