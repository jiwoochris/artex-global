package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/Autumn-27/artex/db"
)

// 상세(GET /api/tasks/{id}) 응답도 목록과 같은 작업 전체 토큰 집계를 실어야 한다.
// 예전에는 목록 핸들러만 dto.Tokens 를 채우고 상세 핸들러는 비워 둬서, 상세 화면의
// 토큰 칸이 늘 0 으로 보였다. 목록/상세 값이 같은지 회귀 검증한다.
func TestGetTaskFillsTokenTotals(t *testing.T) {
	dsn, _, err := db.DSN()
	if err != nil {
		t.Skipf("no database config (%v) - skipping", err)
	}
	d, err := db.Open(dsn)
	if err != nil {
		t.Skipf("postgres unavailable (%v) - skipping", err)
	}
	t.Cleanup(func() { _ = d.Close() })

	task, err := d.CreateTask("task-detail-tokens", "goal", nil, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = d.DeleteTask(task.ID) })

	// kind='result' 행만 집계 대상이다(다른 kind 는 무시).
	if _, err := d.Exec(`
INSERT INTO activity(exploration_id, kind, input_tokens, output_tokens,
    cache_read_tokens, cache_write_tokens, created_at)
VALUES ($1,'result',31,17,5,4,$2), ($1,'tool_result',999,999,999,999,$2)`,
		task.ExplorationID, time.Now()); err != nil {
		t.Fatal(err)
	}

	m := &Manager{pg: d, tasks: map[string]*Task{
		strconv.FormatInt(task.ID, 10): {ID: strconv.FormatInt(task.ID, 10), ExpID: task.ExplorationID},
	}}
	s := &Server{m: m, engine: NewEngine(m)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/tasks/{id}", s.getTask)

	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/tasks/"+strconv.FormatInt(task.ID, 10), nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", rec.Code, rec.Body.String())
	}
	var dto TaskDTO
	if err := json.Unmarshal(rec.Body.Bytes(), &dto); err != nil {
		t.Fatal(err)
	}
	got := dto.Tokens
	if got.InputTokens != 31 || got.OutputTokens != 17 || got.CacheReadTokens != 5 || got.CacheWriteTokens != 4 {
		t.Fatalf("detail tokens = %+v, want {31 17 5 4}", got)
	}
}
