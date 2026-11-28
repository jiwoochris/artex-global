package server

import (
	"encoding/json"
	"net/http"
)

// continueTaskWithModel moves a task onto one LLM profile and makes it run again from
// where it stopped:
//   - running / queued: only the chain changes; the next LLM call uses the new model.
//   - paused: the chain changes and the task is resumed (same path as "resume").
//   - done / failed / timeout: the chain changes and the task is revived, so the planner
//     re-checks its goals on the new model (same revive path as adding a goal).
//
// It replaces the UI's earlier workaround of re-saving a goal unchanged to wake a
// finished task.
func (s *Server) continueTaskWithModel(w http.ResponseWriter, r *http.Request) {
	t, ok := s.m.Task(r.PathValue("id"))
	if !ok {
		writeErr(w, 404, "task not found")
		return
	}
	var req struct {
		LLMProfileID int64 `json:"llm_profile_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, 400, "bad json: "+err.Error())
		return
	}
	ids := []int64{req.LLMProfileID}
	if err := s.validateTaskProfileIDs(ids); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if !s.engine.beginTaskOperation(t.ID) {
		writeErr(w, 409, "task is being deleted")
		return
	}
	defer s.engine.decInflight(t.ID)

	before := t.llmStateSnapshot()
	if _, err := s.m.ReplaceTaskLLMProfiles(t.ID, ids, req.LLMProfileID); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	after := t.llmStateSnapshot()
	if !sameOptionalID(before.ActiveID, after.ActiveID) {
		s.emitManualTaskLLMSwitch(t, before.ActiveID, after.ActiveID)
	}

	lifecycle := t.lifecycleSnapshot()
	outcome := "switched"
	switch {
	case isTerminalStatus(lifecycle.Status):
		s.reviveTask(t)
		outcome = "revived"
	case lifecycle.Paused:
		if _, err := s.applyTaskControl(t, "resume"); err != nil {
			writeErr(w, 409, err.Error())
			return
		}
		outcome = "resumed"
	default:
		t.Notify()
		go s.reconcileConcurrency()
	}
	writeJSON(w, 200, map[string]any{"id": t.ID, "outcome": outcome, "active_llm_profile_id": after.ActiveID})
}
