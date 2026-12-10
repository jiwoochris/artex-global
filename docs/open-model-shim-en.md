# Running ARTEX against a self-hosted OpenAI-compatible model

Field notes from wiring this edition to a private inference endpoint behind an auth
shim, and the settings that had to change before a task would run to completion.
Numbers are the ones that worked; they are a starting point, not a rule.

## Topology

```
ARTEX container ──Bearer──▶ shim (127.0.0.1:8790) ──Modal-Key/Modal-Secret──▶ endpoint
```

ARTEX speaks the OpenAI wire format and sends `Authorization: Bearer <key>`. An
endpoint deployed with `unauthenticated=False` wants `Modal-Key` and `Modal-Secret`
instead, so the shim terminates the bearer and adds the pair. It is also the only
component that sees every call, which is where the request budget, wall clock,
bounded queue, per-call timeout and circuit breaker live.

Set the profile's base URL to `http://host.docker.internal:8790/v1` so the container
reaches the shim on the host loopback.

## Login, the part that bites

The API takes `POST /api/auth/login` with `{"username":"ARTEX","password":"…"}` and
returns a JWT. The username is fixed and case-sensitive; any other value is a 401
even with the right password. Send the token as `Authorization: Bearer`, not as a
cookie. `/api/auth/status` tells you whether the instance is initialised.

## Profile settings for an open model

| Field | Set it to | Why |
|---|---|---|
| `context_window_k` | the model's real window, or the largest the deployment survives | too small truncates the running transcript and the agent loses its own history |
| `max_tokens` | 16384 | reasoning models can spend a small budget on the thinking channel and return an empty answer |
| `retry.empty` | 2 attempts, 3000 ms | an empty completion is the common transient failure on a busy endpoint |
| `retry.stream` / `retry.connect` | 1-2 attempts, 2000 ms | the shim's breaker opens after 3 consecutive failures; retries keep a single blip from killing the task |
| `rate_per_second` | 1.5 | matches a single mid-size GPU allocation; raise only with the operator's agreement |
| `streaming` | true | the UI and the activity stream depend on it |

`max_tokens` on the OpenAI-compatible path defaults higher than some models accept.
If every call returns `400 (max_tokens is too large)`, that is this field, not the prompt.

## Web search

`web_search_backend: ddgs` needs the package inside the image:

```bash
docker exec <container> python3 -m pip install --quiet ddgs
```

The Dockerfile installs it in this fork, so a rebuilt image has it. Enabling search
without the package gives silent empty results, which reads like "nothing found".

## Concurrency

`workers` (System settings, default 3) times the shim's `SHIM_MAX_INFLIGHT` is the
real concurrency. Keep `workers` at or below the shim's `target_concurrency`; setting
it to 2 with a 5-slot shim leaves headroom for a stray retry without queueing.

## What the endpoint must tolerate

Long tool-use transcripts, U+2028 and curly quotes inside JSON strings, and multi-minute
streams. A quiet first token is normal on a cold allocation; the shim's per-call timeout
is 600 s by default and the warm probe gets 2700 s.

## Cost of getting this wrong

An under-tuned profile does not fail loudly: the agent starts, plans, issues one or two
requests, then stalls or loops on an empty completion while the task sits at `created`.
Check `/health` on the shim and the activity stream before blaming the target.
