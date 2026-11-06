# UI and backend improvement plan

Review date: 2026-11-06. Scope: React monitor, NestJS API, capture and policy flows, broker resource persistence, and verification/CI. This is a source-based assessment and implementation plan; no application code was changed. Visual appearance, responsive behavior, MongoDB query plans, and real broker behavior were not exercised.

## Assessment

The feature boundaries are useful and should stay: lazy React routes, feature-local query hooks, shared page/table components, a validated API client, Nest domain modules, and shared production/test HTTP configuration. Capture ingestion already uses revision compare-and-swap, and broker resource creation already supports reconciliation after persistence failure. Improving correctness and bounded data access will deliver more value than a framework or state-management rewrite.

The existing `ANALYSIS.md` contains historical architecture and findings that predate the current capture-only design. The findings below were checked against current source rather than copied from that report. The existing Graphify graph was queried once for navigation, followed by focused source inspection.

## Prioritized findings

P1 means a user flow can fail or results can be misleading. P2 means scalability, recovery, or usability work. Deployment-specific recommendations are identified separately.

### 1. P1 — Policy namespace behavior differs across UI and evaluation paths

Evidence: [policy-form.ts](apps/monitor/src/app/features/policies/lib/policy-form.ts:32) always submits `namespace: ''`; [CreatePolicySheet.tsx](apps/monitor/src/app/features/policies/components/CreatePolicySheet.tsx:30) provides no namespace field. [evaluatePolicy](apps/backend/src/app/policies/policy-evaluator.ts:33) treats an empty namespace as unrestricted, while [statesInRange](apps/backend/src/app/capture/capture.service.ts:93) queries namespace by exact equality. Initial/manual evaluation reads all states, but scheduled and historical evaluation call that exact-match query.

Impact: a manually created policy can initially show matching data, then show no data on scheduled evaluation when captures have a nonempty namespace. Editing a policy created through chat also clears its namespace.

Plan: choose explicit namespace semantics and use one query contract across creation, manual evaluation, scheduling, and historical analysis. Add a namespace field or explicit “all namespaces” choice to the form and preserve it during editing. Preserve legacy empty-namespace behavior deliberately.

Acceptance: the same policy/captures/time produce consistent results through every evaluation entry point; editing a chat-created policy retains its namespace. Cover two namespaces with identical destination names.

### 2. P1 — Clock skew can produce false passing policies

Evidence: [policy-evaluator.ts](apps/backend/src/app/policies/policy-evaluator.ts:49) classifies any receipt before the deadline as passed, including a receipt before publication. Negative latency also enters percentile calculations. The message-detail UI already excludes invalid timing samples.

Plan: define a clock-invalid sample outcome, exclude invalid samples from success and percentile calculations, and expose invalid sample counts in policy details. Validate finite timestamps explicitly and distinguish absence from numeric zero.

Acceptance: send at 12:00:00 and receive at 11:59:59 never increases the passing count or produces a negative p95. Deadline equality, absent receipt, and epoch timestamps have explicit regression coverage.

### 3. P1 — Captured rows expose a delete action that only supports legacy history

Evidence: [MessagesTable.tsx](apps/monitor/src/app/features/messages/components/MessagesTable.tsx:47) passes every selected row's ID to deletion. [MessagesController](apps/backend/src/app/messages/messages.controller.ts:119) delegates only to the legacy Mongoose model; captured IDs are hashes or hash/subscription/service combinations, not legacy ObjectIds. Read/detail paths already distinguish these sources.

Plan: immediately make delete eligibility explicit per row and disable deletion for capture rows until its semantics are defined. Validate mutation IDs and return consistent 400/404 errors instead of Mongoose cast failures. If capture deletion is later required, specify whether it removes a publication or one delivery and how subsequent reports behave.

Acceptance: mixed selections cannot send captured IDs to legacy deletion; legacy deletion works; malformed IDs and missing records produce documented responses.

### 4. P1 — Editing a disabled policy enables it

Evidence: [policyFromForm](apps/monitor/src/app/features/policies/lib/policy-form.ts:32) always returns `enabled: true`, and [PoliciesPage](apps/monitor/src/app/features/policies/index.tsx:58) uses that conversion for both creation and editing.

Plan: distinguish creation defaults from update values; preserve enabled state during edits and provide an explicit control if users should change it there. Preserve namespace as part of finding 1.

Acceptance: editing only a disabled policy's name leaves it disabled; creating a policy retains the intended enabled default.

### 5. P1 — Global rate-limit window is 60 milliseconds

Evidence: [environment.ts](apps/backend/src/app/config/environment.ts:16) defaults `THROTTLE_TTL` to 60, [AppConfigService](apps/backend/src/app/config/app-config.service.ts:48) returns it unchanged, and [HttpModule](apps/backend/src/app/common/http/http.module.ts:17) passes it directly to Throttler. The installed Throttler storage uses the value as milliseconds (`node_modules/@nestjs/throttler/dist/throttler.service.js`, `increment`). Chat route overrides already use 60,000.

Plan: explicitly define the environment setting's unit, convert seconds at the configuration boundary if that is the intended contract, and validate positive integer limits/windows. Define separate budgets for capture bursts, dashboard polling, and AI requests so fixing the global window does not reject normal telemetry traffic.

Acceptance: deterministic tests establish the actual window and 429 behavior; realistic multi-reporter bursts and multiple dashboard tabs stay within their configured budgets.

### 6. P2 — Message polling scales with the full database and payload history

Evidence: [MessagesController](apps/backend/src/app/messages/messages.controller.ts:33) merges and sorts all legacy/captured rows in memory; [trackingRows](apps/backend/src/app/capture/capture.service.ts:75) loads every captured document. The emulator filter is applied after capture loading. [tracking-messages.ts](apps/monitor/src/app/hooks/api/tracking-messages.ts:22) repeats the request every three seconds, and the shared table paginates/filters locally.

Plan: add bounded server pagination, filtering, and stable ordering across both sources. Return lightweight list projections, fetch full payloads only for details, and compute summary counts over the filtered dataset independently of the visible page. Make pagination/filter state shareable in the URL; add polling pause and last-successful-refresh status. Measure before considering streaming or virtualization.

Acceptance: page size bounds response size and browser processing; no duplicate/missing rows across equal timestamps and multiple deliveries; full-dataset totals remain correct; filters reach the database. Use seeded large histories and record response bytes, p95 latency, and query plans before/after.

### 7. P2 — Evaluation work and stored history grow without bounds

Evidence: [EvaluatorService](apps/backend/src/app/policies/evaluator.service.ts:46) evaluates every policy through one `Promise.all`, then inserts the batch; one query rejection prevents the whole batch from being inserted. `evaluateOne` reads all captures. [PolicyEvaluationSchema](apps/backend/src/app/policies/policy-evaluation.schema.ts:12) has indexes but no expiry; `MAX_HISTORY=240` limits reads, not storage. Stored results include per-message analysis. The `running` flag protects only one process.

Plan: use the unified bounded query from finding 1; introduce bounded evaluation concurrency and independent failure handling. Store compact evaluation summaries and fetch bounded message diagnostics on demand. Add configurable evaluation retention without automatically expiring captured evidence. For multiple API replicas, add a database lease/unique evaluation slot. Normalize indexed publication time; validate whether the current date-conversion expression uses the index with MongoDB `explain` before changing it.

Acceptance: one failing policy does not suppress others; retained history stays within policy; large capture histories do not trigger collection-wide manual reads. Test scheduler overlap and two replicas if that deployment is supported. Retention rollout must document the historical data it removes.

### 8. P2 — Persistence succeeds before evaluation can fail the policy request

Evidence: [PoliciesService.create/update](apps/backend/src/app/policies/policies.service.ts:63) writes the policy, then awaits evaluation. If evaluation fails, the response fails even though the change persisted. A create retry can then report a duplicate.

Plan: define saving and evaluation as separate outcomes. Return the saved policy with evaluation pending/failed status, allow safe retry of evaluation, and show that state in the UI. Apply the existing reconciliation principle consistently to resource update/delete paths, which also span broker and database operations.

Acceptance: injected evaluation failure after saving produces truthful UI/API state and no duplicate policy. Inject database failures after resource update/delete and verify that retry messages and behavior match reality.

### 9. P2 — UI loading, empty, failure, and stale-data states need consistent meaning

Evidence: [MessagesPage](apps/monitor/src/app/features/messages/index.tsx:42), policies, and resources render statistics/tables alongside initial load errors; defaults can look like real zero counts. Messages attributes a fetch failure specifically to port 3000 regardless of configured API URL. [App routes](apps/monitor/src/app/app.tsx:37) have no catch-all page. Message detail already offers a useful stale-data warning.

Plan: reuse page states consistently: initial loading, initial error, true empty dataset, filter-empty result, and refresh error with last successful data/time. Add a not-found route. Keep current table keyboard behavior, labels, and focus styles; visually test narrow screens, long identifiers, sheet scrolling, keyboard navigation, and light/dark themes before proposing layout changes.

Acceptance: initial errors never imply a zero dataset; stale rows stay usable with a clear warning; unknown URLs offer navigation; filters can be cleared from an empty state. Add focused browser scenarios at desktop and mobile widths and complete a manual keyboard/focus pass.

### 10. P2 — Browser requests lack timeout/cancellation and AI reply recovery

Evidence: [ApiClient.request](apps/monitor/src/app/lib/api-client.ts:148) uses fetch without a default timeout. Query functions do not pass React Query's cancellation signal. AI backend calls already have a timeout, but [useConversation.ask](apps/monitor/src/app/features/messaging-chat/hooks/useConversation.ts:93) persists a user turn before requesting its reply and has no dedicated retry-reply operation; existing retry-save handles a different failure.

Plan: thread optional abort signals through the client and query hooks without breaking existing callers; add suitable request deadlines and clear timeout errors. Add a retry-reply action that reuses the saved user turn. Redact response bodies from production schema-error logs (`receivedData` currently includes complete responses).

Acceptance: navigating away cancels obsolete reads; a hung request settles; retrying an AI reply does not duplicate the saved user turn or repeat policy mutations; production logs omit message payloads.

### 11. P2 — Capture delivery is explicitly best effort

Evidence: [CaptureSink.cs](examples/servicebus-csharp/CaptureSink.cs:22) uses a three-second timeout and logs failures without buffering or retry. This is documented and intentional, but dropped reports can affect policy results and monitoring completeness.

Plan: keep broker processing independent from telemetry. If reliable monitoring is a product requirement, add a bounded reporting queue, backoff/jitter for retryable failures and 429/503 responses, stable event IDs, and counters for accepted/retried/dropped reports. Define whether restart durability is required before introducing a persistent outbox. Surface capture freshness/completeness in the monitor.

Acceptance: an API outage does not break message handling; queue capacity is bounded; replay remains idempotent; dropped telemetry is observable. This work is conditional on the required telemetry reliability level.

### 12. P2 — Real integration coverage is outside the default CI gate

Evidence: [CI](.github/workflows/ci.yml:28) runs verification and browser tests; [Playwright configuration](apps/monitor-e2e/playwright.config.ts:39) uses Chromium and starts only Vite. Browser scenarios mock APIs. `test:brokers` and `test:csharp` exist in [package.json](package.json:14) but are not CI steps.

Plan: retain fast mocked scenarios, then add a separate disposable-service integration job for MongoDB, LocalStack, and supported Service Bus emulator environments. Cover capture-to-detail, policy scheduling, broker provisioning/reconciliation, and the C# reporter. Run it on relevant changes or a dedicated schedule according to runtime cost. Add targeted tests for findings 1–5 to the normal gate.

Acceptance: published test results clearly distinguish mocked browser coverage from real persistence/broker integration; a broken capture contract fails an integration gate.

## Implementation sequence

Estimates are focused engineering days including regression tests, not measured delivery commitments. Land each unit independently.

| Order | Work package | Findings | Estimate | Exit condition |
| --- | --- | --- | --- | --- |
| 1 | Correct policy identity, namespace, timing, and edit behavior | 1, 2, 4 | 2–3 days | All evaluation paths agree; invalid timing cannot pass; edits preserve state |
| 2 | Correct mutation eligibility, rate units, and partial success responses | 3, 5, 8 | 1–2 days | Honest API/UI outcomes, supported delete selections, verified request budgets |
| 3 | Bound list queries and evaluation cost/storage | 6, 7 | 3–5 days | Bounded page and evaluation work, measured query plans, documented retention |
| 4 | Improve monitoring states, navigation, and request/reply recovery | 9, 10 | 2–3 days | Clear freshness/error states, recoverable chat, mobile/keyboard checks |
| 5 | Exercise real service flows and decide telemetry guarantees | 11, 12 | 2–4 days, plus durable reporting if required | Reproducible integration gate and agreed capture reliability contract |

Add regression tests with each change; do not postpone correctness coverage to package 5. Preserve existing feature/module boundaries, public hook compatibility, validation/error envelopes, and the Graphify pre-commit hook. No new dependencies are required for the first packages.

For use beyond trusted local development, separately establish access control for dashboard, conversation, and broker-management endpoints: the observed global guard is a throttler, while capture alone checks a bearer token. Treat this as a deployment prerequisite if remote/shared access is intended, rather than assuming authentication exists because CORS is configured.

## Verification record

- `yarn verify` first stopped in Corepack because the package-registry hostname could not be resolved. The bundled Yarn launcher bypassed the download, then Nx encountered Windows socket-path limitations.
- Reran the same verification with process-local `NX_DAEMON=false` and `NX_ISOLATE_PLUGINS=false` using `node .yarn/releases/yarn-1.22.22.cjs verify`. Nx reported **11 of 12 tasks succeeded**, including five cached results. The backend test task failed: **19 suites passed, 1 failed; 122 tests passed, 3 failed**.
- All three reported failures were HTTP configuration tests whose fetch calls were denied loopback access (`connect EACCES 127.0.0.1`). They require a rerun in an environment permitting local HTTP connections; this result does not establish an application regression or a fully green verification run.
- Host Node was 24.19.0; `.nvmrc` and CI specify Node 22. Repeat the gate with Node 22 when implementing the first package. Browser tests, visual review, database explain/load tests, and real broker integration were not run in this assessment.

No application changes have been implemented. Start with package 1 because it directly affects whether policy results can be trusted.


## Implementation progress — 2026-11-06

Implemented: namespace preservation and wildcard query consistency; disabled-state preservation; exclusion of clock-invalid policy samples; capture row selection protection and legacy delete ID validation; throttle seconds-to-milliseconds conversion and positive validation; sequential failure-isolated policy evaluation with range-limited manual reads; opt-in retention via POLICY_EVALUATION_RETENTION_DAYS; browser request deadlines and response-body log redaction; initial message error state and catch-all navigation. Added policy timing and form regression tests.

Remaining: full server pagination/filtering and summary API, distributed evaluation coordination and compact result storage, explicit partial-success API outcomes, complete request cancellation/chat reply retry, durable capture reporting, real-service CI job, and browser/visual verification. Retention is disabled unless a positive day count is configured; enabling it expires older evaluation records through MongoDB TTL.
