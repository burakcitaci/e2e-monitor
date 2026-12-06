# Engineering review

## Executive summary

The December 6, 2026 review started at `c89b217` with existing working-tree changes across the API, monitor, browser tests, and C# example. The refactor centralizes policy-route lookup for both chat modes and simplifies timestamp handling in delivery-policy evaluation. Two production dependency matches rated critical by the registry were patched. The root agent guide now records the engineering standards and quality gates for future changes.

## Initial codebase and architecture assessment

| Area                 | Responsibility and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monitor              | The Vite/React shell loads feature routes. Components render local UI state, TanStack Query owns server state, and the API client validates versioned HTTP responses with Zod. [Routes](../apps/monitor/src/app/app.tsx) · [API client](../apps/monitor/src/app/lib/api-client.ts)                                                                                                                                                                                                                                           |
| API                  | Nest bootstrap configures validation, serialization, versioning, and CORS. Feature controllers call services. Mongoose owns persistence, and provider SDKs stay in backend adapters. [Bootstrap](../apps/backend/src/bootstrap/configure-application.ts) · [Composition](../apps/backend/src/app/app.module.ts) · [Provisioning adapter](../apps/backend/src/app/message-resources/broker-provisioner.service.ts)                                                                                                            |
| Capture and policies | External publishers and subscribers report lifecycle events. MongoDB snapshots feed message queries and the scheduled evaluator. Pure state and evaluation functions calculate outcomes while services handle persistence and scheduling. Capture state still imports a Nest exception and the transport DTO. [Capture service](../apps/backend/src/app/capture/capture.service.ts) · [Capture state](../apps/backend/src/app/capture/capture-state.ts) · [Evaluator](../apps/backend/src/app/policies/evaluator.service.ts) |
| Chat and brokers     | Both Gemini modes prepare drafts for review. Chat depends on capture context and the saved resource catalog. Provisioning reconciles broker entities and MongoDB records. The independent .NET example owns publishing, consumption, and capture reporting. [Chat module](../apps/backend/src/app/messaging-chat/messaging-chat.module.ts) · [Example](../examples/servicebus-csharp/README.md)                                                                                                                              |
| Shared and tests     | The browser-safe entities package is a dependency of both apps. The Playwright project depends on the monitor and entities and mocks API responses. Nx reported four workspace projects, four project edges, and zero project cycles. [Shared package](../libs/shared/entities/package.json) · [Browser project](../apps/monitor-e2e/project.json)                                                                                                                                                                           |

The retained architecture is feature-based. Dependency injection and the shared TypeScript library already provide seams for focused tests. The project graph establishes direction between Nx projects. The source review also checked Nest module composition and the selected capture, policy, and chat paths. [Workspace guide](../README.md)

## Prioritized findings

### Critical

- **Patched production dependencies.** Mongoose and Express's proxy-address dependency matched critical registry advisories. This is a dependency hygiene finding. The reviewed source uses a fixed `countDocuments({})` filter and sets no Express proxy trust. The two same-major patches took small effort and carry low change risk. They removed both production matches. [Mongoose advisory](https://github.com/advisories/GHSA-pcrw-h46h-c93h) · [proxy-addr advisory](https://github.com/advisories/GHSA-jqcg-44mw-7w3h)

### High

- **Policy identity can drift under concurrent edits.** A partial write uses a uniqueness key computed from an earlier read. Concurrent administrator changes can leave this key out of sync with the stored rule. Delimiter-joined identity also allows ambiguous field boundaries. Define identity semantics, guard concurrent writes, and reconcile existing records. Medium to large effort with high compatibility and data risk. The benefit is reliable uniqueness and repeatable updates. [Policy service, lines 16–29 and 106–132](../apps/backend/src/app/policies/policies.service.ts)
- **Additional dependency advisories remain.** Production still has high-severity matches. The full tree still has critical matches. Runtime reachability varies by package and deployment. Prioritize runtime advisories and then build and test dependencies. Medium to large effort with risk varying by upgrade. The benefit is reduced dependency and supply-chain exposure. [Manifest](../package.json) · [Lockfile](../yarn.lock)

### Medium

- **Duplicate route mapping and overbroad reads.** Both chat modes independently flattened captured history, deduplicated route tuples, and applied the same cap. This duplicated one business rule and fetched full snapshots for a metadata read. Applied a single projected read and an in-process cap with small effort and low change risk. Both modes now share one rule and receive only route metadata. Measure the still-unbounded projected read before choosing a streaming or indexed approach. [Capture service](../apps/backend/src/app/capture/capture.service.ts)
- **Logging has no explicit redaction boundary.** HTTP logging uses request URLs and diagnostic details from exception objects. Query values and provider error details can reach logs. Agree on safe fields and test representative errors before centralizing redaction. Medium effort with moderate diagnostic risk. The benefit is reduced incidental data exposure. [Request logging](../apps/backend/src/app/common/http/logging.interceptor.ts) · [Exception filter](../apps/backend/src/app/common/http/http-exception.filter.ts) · [Logger](../apps/backend/src/app/common/logging/logger.service.ts)
- **Transport coupling and permissive tags.** Capture state directly depends on a Nest exception and the transport DTO, which couples a domain rule to the delivery mechanism. Nx tag constraints are permissive. Consider a typed domain error at an existing feature seam and narrower tags after confirming allowed dependencies. Medium effort with moderate architecture and CI risk. The benefit is enforceable dependency direction. [Capture state](../apps/backend/src/app/capture/capture-state.ts) · [Boundary lint](../eslint.config.mjs)

### Low

- **Repeated evaluation work.** Policy evaluation repeatedly parsed one publication timestamp and interleaved eligibility checks with route matching. A small, low-risk refactor parses each publication timestamp once and gives the inclusive window boundaries direct test coverage. [Evaluator rule](../apps/backend/src/app/policies/policy-evaluator.ts)
- **Tooling guidance conflicted with executable configuration.** The guide named a different Graphify hook command and described `yarn verify` without the build targets. The hook runs both update and clustering, and its final status comes from the last command. Corrected the guide with small effort and low risk so it now reflects both commands. Any hook failure-policy change can be reviewed independently. [Hook](../.husky/pre-commit) · [Scripts](../package.json)

The duplicated route rule and framework coupling are concrete maintainability findings. A wider service split, alternative folder layout, or blanket complexity threshold would require evidence from a concrete change.

## Applied refactorings and changed files

- `apps/backend/src/app/capture/capture.service.ts` owns the route query and its cap. `capture.spec.ts` verifies first-seen route order, deduplication, the cap, and the metadata projection. [Capture service](../apps/backend/src/app/capture/capture.service.ts) · [Capture tests](../apps/backend/src/app/capture/capture.spec.ts)
- The two chat services consume the same capture read and their respective tests exercise the structured prompt and tool reply. The evaluation service derives its private input type from the range method it actually calls. [Structured service and tests](../apps/backend/src/app/messaging-chat/messaging-chat.service.ts) · [Structured tests](../apps/backend/src/app/messaging-chat/messaging-chat.service.spec.ts) · [Tool service](../apps/backend/src/app/messaging-chat/messaging-chat-tools.service.ts) · [Tool tests](../apps/backend/src/app/messaging-chat/messaging-chat-tools.service.spec.ts) · [Evaluation service](../apps/backend/src/app/policies/evaluator.service.ts)
- `policy-evaluator.ts` separates route eligibility from time-window eligibility. A characterization test passed on the original implementation and on the refactor for invalid and out-of-window timestamps and both inclusive endpoints. [Evaluator rule](../apps/backend/src/app/policies/policy-evaluator.ts) · [Characterization test](../apps/backend/src/app/policies/policy-evaluator.spec.ts)
- `package.json` raises the Mongoose minimum to `8.24.3`. `yarn.lock` installs Mongoose `8.24.3` and `proxy-addr` `2.0.8` with unchanged dependency mappings. [Manifest](../package.json) · [Lockfile](../yarn.lock)
- `AGENTS.md` records naming and SOLID, dependency direction, errors and security, testing, incremental refactoring, documentation, approvals, and the definition of done. One root guide was found in the repository instruction scopes. This dated report records the one-time findings. [Agent guide](../AGENTS.md)

The capture feature is the owner of observed route data. Both chat modes reuse that existing service seam. The implementation uses a MongoDB projection and an in-process cap, preserving the existing route fields and encounter order. The existing HTTP contracts, document schemas, broker actions, and evaluation timing rules remain compatible. The changes fit the current architecture and require no new runtime packages.

## Verification

### Test results

- `yarn verify` reached 11 of 12 tasks on the sandboxed baseline. Three Nest contract tests could not reach their temporary HTTP server. The loopback-enabled backend rerun passed all 131 tests. After the changes, all 133 backend tests and 32 monitor tests passed on Node 22.23.5. The management script passed 6 tests.
- Playwright discovered 28 tests. The initial browser run could not start because the installed Chromium revision differed from the repository's pinned revision. On Node 22.23.5, `yarn test:e2e` passed all 28 mocked browser tests with the pinned shell.

### Build results

All 12 `yarn verify` tasks passed on Node 22.23.5, including the shared TypeScript library, Webpack API, and Vite monitor builds. The independent C# example built with the .NET 10 SDK and reported zero warnings and errors. The verification used the cached Yarn 1.22.22 CLI, disabled Nx task caching, and ran Nx plugins in-process because the default sandbox socket path exceeded the Windows limit.

### Other quality gates

- Strict type checking, changed-file Prettier, and Git whitespace checks passed. ESLint reported 0 errors and 10 pre-existing warnings. Nx reported 4 projects, 4 dependency edges, and 0 project cycles. The root agent instructions were reviewed against actual tooling.
- The frozen lockfile installed both patches and integrity passed with matching install flags. The full Yarn audit went from 898 matches across 2,285 scanned packages to 896, with critical matches decreasing from 20 to 18. The production audit went from 40 matches across 434 packages to 38, with critical matches decreasing from 2 to 0. Production still has 16 high, 17 moderate, and 5 low matches. Both audit scopes return nonzero because advisories remain.

### Live integration checks

The Compose configuration parsed successfully. Both smoke commands reached the API and MongoDB. The first Azure queue provision failed with `502` and `ECONNRESET` before the suites reached AWS or the C# messaging scenarios. The reset persisted on Node 22 with IPv4 loopback preference. The local services were returned to their prior stopped state after verification.

### Verification limits

No live Gemini exchange, production deployment, or load test was performed. Coverage, source-level cycles across every file, and repository-wide complexity and duplication metrics were outside the measured checks. The route scan and policy identity change still need representative data. The Graphify launcher was blocked by Windows app control. Direct reading of the existing graph and source verification supplied the navigation evidence.

## Before and after assessment

These are subjective scores for the reviewed workspace and changed paths. The counts under Verification are measured.

| Category             | Before | After | Evidence                                                                                                                                    |
| -------------------- | -----: | ----: | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Readability          |      7 |     8 | Chat calls express the intent of the route lookup, and the evaluator names the two eligibility checks in its control flow.                  |
| Maintainability      |      6 |     7 | A single route policy and durable engineering guide reduce the number of places that need to change together.                               |
| Testability          |      7 |     8 | The existing unit and contract seams now cover the route cap, projection, and timestamp endpoints.                                          |
| Architecture         |      7 |     7 | Existing Nx and Nest boundaries support the changes. Capture state still depends on transport and framework types.                          |
| Modularity           |      7 |     8 | Chat consumes one route result shape, and policies use the dedicated range-read path.                                                       |
| Security             |      5 |     6 | Two critical production dependency matches were removed. Other advisories and log redaction remain open.                                    |
| Reliability          |      7 |     7 | Timestamp behavior is covered, while policy write consistency and live broker verification still need attention.                            |
| Complexity           |      6 |     7 | One route-mapping implementation replaces two, and publication timestamp parsing is performed once per eligible route match.                |
| Extensibility        |      7 |     7 | New chat modes can reuse the route read. Richer provider-specific routes and stronger boundary rules need design decisions.                 |
| Consistency          |      7 |     8 | Both chat modes now receive the same route shape and cap from a shared implementation.                                                      |
| Overall code quality |      7 |     7 | The targeted paths improved. Data consistency, remaining advisories, and broader architecture enforcement limit the workspace-level change. |

## Follow-up implementation

- Policy writes use an unambiguous, versioned key and the existing unique index. Case, whitespace, and default values retain their duplicate-check semantics. Keyless and legacy records are compared by their rule fields. Partial writes retry against the latest timestamp. Existing records are reconciled on identity-changing edits without a bulk rewrite. Upgrade all API writers together when deploying the new encoding. The live MongoDB smoke exercised delimiter collisions, legacy duplicates, and simultaneous partial writes. [Policy service](../apps/backend/src/app/policies/policies.service.ts)
- HTTP logs record method, registered route, duration or status. They exclude URL values and upstream exception details. Capture state uses a domain error mapped to the existing HTTP conflict response. Nx tags enforce the observed app-to-library boundaries. The pre-commit hook now stops immediately if its graph update fails. [HTTP logging](../apps/backend/src/app/common/http/logging.interceptor.ts) · [Capture state](../apps/backend/src/app/capture/capture-state.ts) · [Boundaries](../eslint.config.mjs) · [Hook](../.husky/pre-commit)
- Chat reads observed routes through a projected MongoDB cursor. Iteration stops at 200 distinct routes and closes the cursor. Three local reads over 10,000 synthetic captures with 2 KiB payloads took 32, 17, and 17 ms. This measures a dataset with distinct routes. Sparse datasets can require additional scanning. [Capture service](../apps/backend/src/app/capture/capture.service.ts)
- Both live smoke suites passed after waiting for Azure emulator health. The suites checked all four resource types, the C# delivery lifecycle, SNS binding, and live policy writes. [Live smoke test](../apps/backend/test/broker-resources.integration.cjs)
- Final Node 22 verification passed with 137 backend tests, 32 monitor tests, and 28 mocked Chromium tests. Build, lint, type checking, changed-file formatting, and the workspace dependency check also passed.
- The production audit fell from 38 matches to 0. The full audit fell from 896 to 149 matches, with zero high or critical matches, 104 moderate, and 45 low. The changes removed the unused optional Webpack dev server and declared the existing Express types directly. Windows blocked replacement of Nx's native module, so Nx stays on 24.0.1 with a scoped resolution to Undici 7.30.1. Yarn warns because Nx declares an exact version. Remove the resolution when upgrading to an Nx release with patched Undici, such as 24.1.1. [Manifest](../package.json) · [Lockfile](../yarn.lock)
