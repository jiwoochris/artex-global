# Lab runs: ARTEX against a private, shim-fronted endpoint

> Operator doc. It describes how to drive a lab run from the console API when the model is a
> self-hosted OpenAI-compatible endpoint reached through a bearer shim, rather than a hosted
> provider. Written from a working run on 2026-12-10.

## Why a shim

A private deployment is not exposed to the internet and wants its own key and secret headers, which
does not match the `Authorization: Bearer` that ARTEX sends. The shim is the only component that
holds the platform credential: it takes a bearer token, forwards to one fixed upstream, and adds the
headers server side. It also owns the budget, the per-call timeout and the breaker. Point ARTEX at
`http://host.docker.internal:<port>/v1` when the shim runs on the host and ARTEX runs in Docker.

## Set the profile, then make it active

`POST /api/llm` persists the configuration, but the running engine keeps the provider it built at
startup until the active profile is reapplied. Both steps are required:

```bash
TOK=...                       # POST /api/auth/login {"username":"ARTEX","password":...}
curl -sX POST -H "Authorization: Bearer $TOK" -H 'content-type: application/json' \
  127.0.0.1:8787/api/llm \
  -d '{"provider":"openai","model":"<model>","base_url":"http://host.docker.internal:8790/v1",
       "api_key":"<shim token>","rate_per_second":1.5,"context_window_k":64}'
curl -sX POST -H "Authorization: Bearer $TOK" -H 'content-type: application/json' \
  127.0.0.1:8787/api/llm/profiles/active -d '{"id":<profile id>}'
```

Confirm from the log, not from the response body:

```
[engine] built provider for LLM profile <id> (openai / <model>)
[engine] LLM reapplied from active profile: openai / <model>
```

`rate_per_second` protects the endpoint. `context_window_k` sizes compaction, so set it to what the
model really has, not the default.

## Testing the endpoint

`POST /api/llm/test` with a body of `{}` tests nothing: the handler builds its config from the
request, so an empty body falls back to the Anthropic default and returns a misleading
`401 invalid x-api-key`. Send the fields explicitly, or `{"profile_id":<id>}` on a build that
backfills them:

```bash
curl -sX POST -H "Authorization: Bearer $TOK" -H 'content-type: application/json' \
  127.0.0.1:8787/api/llm/test \
  -d '{"provider":"openai","model":"<model>","base_url":"http://host.docker.internal:8790/v1",
       "api_key":"<shim token>","streaming":true}'
# {"ok":true,"latency_ms":...,"reply":"OK"}
```

## Scripted run

`POST /api/tasks` takes `name`, `description`, `goal`, `timeout_seconds`, `coverage_enabled` and
`seed_first_intent`. The goal is the whole brief: proven facts, dead ends, goal order and the
precondition rule, because the planner re-derives them otherwise. A new task starts on its own; the
control route only accepts `pause` and `resume`.

Put the read-only posture and every known landmine in `POST /api/tasks/{id}/constraints`:

```bash
curl -sX POST -H "Authorization: Bearer $TOK" -H 'content-type: application/json' \
  127.0.0.1:8787/api/tasks/<id>/constraints \
  -d '{"kind":"deny","text":"Read-only: no writes to the target, no account creation"}'
```

`kind` is `allow` or `deny`. Constraints are injected into the planner and the workers; a landmine
left out of them (an IP blacklist after three failures, a service that restarts on load) will be
stepped on.

## Reading the run

`GET /api/tasks/{id}` carries `status`, `goals_total`, `in_flight` and the finding counts. Findings
and their traffic come from `/api/exploration/findings`,
`/api/exploration/findings/{id}` and `/api/exploration/findings/{id}/traffic`. As with any agent,
treat a finding as a lead until the pair is re-issued by hand.

## Failure modes seen

- The shim's wall clock and request budget are per process. A restart resets them, so raise the caps
  before a long run instead of restarting mid-run.
- A cold upstream returns `503` while weights load and `502` if the container is gone; the client
  retries, but the first turn of a run must not be the thing that waits for the model.
- If Docker Desktop is restarted under a running task, the engine resets its stuck `running` intents
  to `open` on boot and the task continues. Nothing is lost but the in-flight turns.
