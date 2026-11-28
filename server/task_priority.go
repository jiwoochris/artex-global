package server

import "net/http"

// setTaskPriorityHandler sets one task's manual queue priority (higher = admitted
// sooner among queued tasks). POST /api/tasks/{id}/priority {"priority": n}.
func (s *Server) setTaskPriorityHandler(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, ok := s.m.Task(id); !ok {
		writeErr(w, 404, "task not found")
		return
	}
	var body struct {
		Priority int `json:"priority"`
	}
	if err := decode(r, &body); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if body.Priority < 0 {
		body.Priority = 0 // priority is a non-negative rank; clamp junk input
	}
	if _, err := s.m.SetTaskPriority(id, body.Priority); err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	go s.reconcileConcurrency()
	writeJSON(w, 200, map[string]any{"ok": true, "priority": body.Priority})
}

// reorderQueueHandler reorders the queue by assigning descending priorities to the
// given ids (first = highest). POST /api/tasks/queue-order {"ids": ["7","3",...]}.
// Used by drag / move-up-down in the Queued-filtered task list. IDs are never
// touched — only the priority value.
func (s *Server) reorderQueueHandler(w http.ResponseWriter, r *http.Request) {
	var body struct {
		IDs []string `json:"ids"`
	}
	if err := decode(r, &body); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	n := len(body.IDs)
	for i, id := range body.IDs {
		if _, err := s.m.SetTaskPriority(id, n-i); err != nil {
			writeErr(w, 500, err.Error())
			return
		}
	}
	go s.reconcileConcurrency()
	writeJSON(w, 200, map[string]any{"ok": true, "count": n})
}
