package report

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
	"unicode"

	"github.com/Autumn-27/artex/db"
)

// containsHan returns true if the string contains CJK Han (Chinese) characters.
// English, digits and symbols are not Han, so they do not trip it.
func containsHan(s string) (rune, bool) {
	for _, r := range s {
		if unicode.Is(unicode.Han, r) {
			return r, true
		}
	}
	return 0, false
}

func sampleFindingNode(t *testing.T) *db.Node {
	t.Helper()
	payload, err := json.Marshal(map[string]any{
		"vulnclass": "SQL Injection",
		"name":      "Login form SQL injection",
		"severity":  "high",
		"summary":   "Error-based SQL injection confirmed in the login parameter.",
		"evidence":  map[string]string{"poc": "' OR '1'='1"},
	})
	if err != nil {
		t.Fatalf("failed to marshal payload: %v", err)
	}
	return &db.Node{ID: 1, Kind: "finding", Payload: payload}
}

func sampleDBFinding() *db.DBFinding {
	return &db.DBFinding{
		ID:              123,
		VulnClass:       "SQL Injection",
		Name:            "Login form SQL injection",
		Severity:        "high",
		Summary:         "Error-based SQL injection confirmed in the login parameter.",
		Evidence:        "' OR '1'='1",
		Status:          "confirmed",
		Report:          "Detailed analysis body.",
		CreatedAt:       time.Date(2026, 10, 4, 2, 30, 0, 0, time.UTC),
		EvidenceVersion: 2,
		TaskDescription: "Penetration test against the demo target",
		TrafficBindings: []db.FindingTrafficBinding{
			{
				ID:   9,
				Role: "request",
				Note: "Point where the injection payload was sent",
				Snapshot: db.TrafficEvidenceSnapshot{
					Method: "POST",
					URL:    "https://sandbox.local/login",
					Status: 200,
				},
			},
		},
	}
}

// TestReportMarkdownLocalized verifies the exploration-graph report (report.Markdown)
// scaffolding is English and contains no Chinese Han characters.
func TestReportMarkdownLocalized(t *testing.T) {
	out := Markdown(Input{
		Title:       "Demo task",
		Goal:        "Full sweep of the sandbox",
		GeneratedAt: time.Date(2026, 10, 4, 2, 30, 0, 0, time.UTC),
		AssetCounts: map[string]int{"host": 2, "url": 5},
		Findings:    []*db.Node{sampleFindingNode(t)},
	})
	if r, ok := containsHan(out); ok {
		t.Fatalf("report scaffolding still contains Chinese Han %q:\n%s", string(r), out)
	}
	for _, want := range []string{
		"# Penetration Test Report: Demo task",
		"- **Task goal**: Full sweep of the sandbox",
		"- **Generated at**:",
		"## Summary",
		"- Confirmed vulnerabilities: **1**",
		"## Vulnerabilities",
		"**PoC / Evidence:**",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("report scaffolding missing %q", want)
		}
	}
}

// TestReportMarkdownEmptyLocalized verifies the empty-state notice is English.
func TestReportMarkdownEmptyLocalized(t *testing.T) {
	out := Markdown(Input{Title: "Empty task", GeneratedAt: time.Now()})
	if r, ok := containsHan(out); ok {
		t.Fatalf("empty report still contains Chinese Han %q:\n%s", string(r), out)
	}
	if !strings.Contains(out, "_No vulnerabilities were confirmed in this run._") {
		t.Errorf("empty-report notice is not English:\n%s", out)
	}
}

// TestFindingsMarkdownLocalized verifies the summary/detail Markdown export scaffolding and
// severity labels are English and contain no Chinese Han.
func TestFindingsMarkdownLocalized(t *testing.T) {
	f := sampleDBFinding()
	out := FindingsMarkdown([]*db.DBFinding{f}, time.Date(2026, 10, 4, 2, 30, 0, 0, time.UTC))
	if r, ok := containsHan(out); ok {
		t.Fatalf("vulnerability summary report still contains Chinese Han %q:\n%s", string(r), out)
	}
	for _, want := range []string{
		"# Vulnerability Summary Report",
		"- **Generated at**:",
		"- **Total vulnerabilities**: 1",
		"## Summary",
		"| Severity | Count |",
		"| Critical |", "| High |", "| Medium |", "| Low |", // severity labels
		"## Vulnerability Details",
		"- **Class**: SQL Injection",
		"- **Status**: confirmed",
		"- **Owning task**: Penetration test against the demo target",
		"- **Found at**:",
		"**Evidence:**",
		"**Detailed report:**",
		"## Linked Traffic Evidence",
		"Evidence version: 2, binding count: 1.",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("summary report missing %q", want)
		}
	}

	single := SingleFindingMarkdown(f, time.Date(2026, 10, 4, 2, 30, 0, 0, time.UTC))
	if r, ok := containsHan(single); ok {
		t.Fatalf("single-finding report still contains Chinese Han %q:\n%s", string(r), single)
	}
	for _, want := range []string{
		"- **Severity**: high",
		"## Overview",
		"## Evidence",
		"## Detailed Report",
		"[Request message](evidence/123/9/request.http)",
		"[Response message](evidence/123/9/response.http)",
	} {
		if !strings.Contains(single, want) {
			t.Errorf("single-finding report missing %q", want)
		}
	}
}

// TestFindingsCSVLocalized verifies the CSV export header is English and contains no Chinese Han.
// (Only the header row after the BOM needs to be English; data values are left as-is.)
func TestFindingsCSVLocalized(t *testing.T) {
	raw := FindingsCSV([]*db.DBFinding{sampleDBFinding()})
	out := strings.TrimPrefix(string(raw), "\xEF\xBB\xBF")
	header := strings.SplitN(out, "\n", 2)[0]
	if r, ok := containsHan(header); ok {
		t.Fatalf("CSV header still contains Chinese Han %q: %s", string(r), header)
	}
	for _, col := range []string{"ID", "Name", "Class", "Severity", "Status", "Owning task", "Found at", "Summary", "Traffic evidence count", "Traffic evidence IDs"} {
		if !strings.Contains(header, col) {
			t.Errorf("CSV header missing column %q: %s", col, header)
		}
	}
}
