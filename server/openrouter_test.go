package server

import "testing"

func TestNormalizeProviderRouting(t *testing.T) {
	got, err := normalizeProviderRouting(` { "order": ["deepinfra/fp8"], "allow_fallbacks": false } `)
	if err != nil || got != `{"allow_fallbacks":false,"order":["deepinfra/fp8"]}` {
		t.Fatalf("got %q, %v", got, err)
	}
	for _, empty := range []string{"", "{}"} {
		if got, err := normalizeProviderRouting(empty); err != nil || got != "" {
			t.Fatalf("%q: got %q, %v", empty, got, err)
		}
	}
	if _, err := normalizeProviderRouting("[1]"); err == nil {
		t.Fatal("a JSON array must be rejected")
	}
}

func TestOpenRouterModelIDPattern(t *testing.T) {
	for _, ok := range []string{"xiaomi/mimo-v2.6-flash", "baidu/ernie-5.5-flash-preview:free", "deepseek/deepseek-v4.1-flash-1017:batch"} {
		if !openRouterModelID.MatchString(ok) {
			t.Fatalf("%q should match", ok)
		}
	}
	for _, bad := range []string{"", "mimo", "a/b/c", "../x/y", "a/b?x=1", "a/b#c"} {
		if openRouterModelID.MatchString(bad) {
			t.Fatalf("%q must not match", bad)
		}
	}
}
