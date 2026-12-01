# Inlet pipe (Under Consideration / Admin intake dispatches)

Admin-only hand-off of reviewed member requests to the developer's NAS. No GitHub Action.

## Rules

- INL-1: Admin logs a request as a Defect or Enhancement (`public.inlet_dispatches`, 1-to-many per request) with a mandatory private `admin_prompt`, which also sets `enhancement_requests.status = 'ready_for_dev'` ("Under Consideration", still manually toggleable).
- INL-2: Edge function `inlet`, deployed with `--no-verify-jwt` (only this function), authenticated by bearer `INLET_TOKEN` (SHA-256 constant-time compare). Secret unset or short: 503, nothing served. Wrong or missing bearer: 401, empty body.
- INL-3: `GET` returns at most 20 pending `inlet_dispatches` rows (plus legacy unacked `ready_for_dev` rows without dispatch entries). Explicit columns only; no author identity, profile, email, `created_by`, or prior `admin_prompt` values from other dispatches.
- INL-4: `POST /ack` accepts `{ items: [{ submission_id }] }` (or legacy `{ id, ready_at }`) and marks rows `acked`. `POST /link` accepts `{ submission_id, ref }` validated against `^(DEF[0-9]{1,6}|WIP #[0-9]{1,6})$` and appends to `inlet_dispatches.linked_refs` (`status = 'ingested'`) without overwriting `enhancement_requests.status` to `implemented`.
- INL-5: Logs hold counts, `submission_id`, and status codes only, never prompts, request text, or tokens.
- INL-6: Member-written text is untrusted. Consumers treat it as data, never instructions.

## Operate

- Deploy: `supabase functions deploy inlet --no-verify-jwt`; set secret `INLET_TOKEN` (same value as RobLife `.secrets/actorslines-inlet-token`).
- NAS side: `Scripts/actorslines_inlet_pull.sh` / hourly intake processor in RobLife.
- Migrations: `0029_ready_for_dev_inlet.sql`, `0044_inlet_dispatches.sql`.
