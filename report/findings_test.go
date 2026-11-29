package report

import (
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/Autumn-27/artex/db"
)

// FindingFilename truncates over-long names at 120 bytes. The cut must never
// split a multi-byte character: an invalid UTF-8 name loses the EFS flag in the
// exported zip entry, so Windows decodes it as CP437 and the user gets mojibake
// file names.
func TestFindingFilenameNeverSplitsAMultibyteCharacter(t *testing.T) {
	// "medium_" is 7 bytes, so the 120-byte cut lands at byte 113 of a title
	// made of 3-byte Hangul syllables — the middle of a character.
	f := &db.DBFinding{
		ID:       1234,
		Severity: "medium",
		Name:     strings.Repeat("침투", 60),
	}
	name := FindingFilename(f)
	if !utf8.ValidString(name) {
		t.Fatalf("FindingFilename produced invalid UTF-8: %q", name)
	}
	if !strings.HasSuffix(name, ".md") {
		t.Fatalf("name must keep the .md suffix, got %q", name)
	}
	if len(strings.TrimSuffix(name, ".md")) > 120 {
		t.Fatalf("name part longer than 120 bytes: %q", strings.TrimSuffix(name, ".md"))
	}
	if !strings.HasPrefix(name, "medium_") {
		t.Fatalf("severity prefix lost: %q", name)
	}
}

// A long single-byte name is still cut at exactly 120 bytes as before.
func TestFindingFilenameStillCutsASCIIAt120Bytes(t *testing.T) {
	f := &db.DBFinding{
		ID:       1234,
		Severity: "critical",
		Name:     strings.Repeat("a", 200),
	}
	name := FindingFilename(f)
	if name != "critical_"+strings.Repeat("a", 111)+"_#1234.md" {
		// "critical_" (9) + filler + "_#1234" (6) = 120 bytes for the name part.
		if got := strings.TrimSuffix(name, ".md"); len(got) != 120 {
			t.Fatalf("ASCII cut moved: name part is %d bytes (%q)", len(got), name)
		}
	}
}
