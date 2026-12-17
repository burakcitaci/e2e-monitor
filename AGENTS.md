# Agent Guide & Cost Optimization

## Response Budget & Cost Reduction (Strict)

- **Be concise:** Provide direct, production-ready code implementations immediately. Avoid conversational filler, preambles, and repetitive post-code summaries.
- **Explanation Limit:** Limit explanatory or architectural commentary to a maximum of 3 lines per response.
- **No Unsolicited Scans:** Do not execute full-repository searches, broad `grep`/`rg` commands, or structural directory listings unless specifically requested or required for the immediate task.
- **Use Diffs:** Present code updates as compact, targeted Git-style diffs or specific function rewrites instead of outputting entire unchanged files. This directly reduces output token costs.

## Graphify (Code Intelligence)

- Before editing for each implementation, refresh the local graph with `graphify update .` and run a focused query for the relevant symbol or relationship. Use the result to locate the affected code, callers, and tests, then verify key findings against the source.
- After the final edit, refresh the graph again and query the affected symbol or relationship to verify it. Complete both steps before reporting the implementation complete. Reuse the graph findings during the task and query again for new dependency questions.
- Start with an exact symbol and `graphify query "<symbol>" --budget 300`. Prefer `graphify path "<A>" "<B>"` for connections and `graphify explain "<symbol>"` for a focused concept. Narrow noisy queries before increasing their budget; never request a whole traversal just because output was truncated.
- After navigation, read only relevant source sections and use targeted `rg` searches for implementation details. Avoid dumping whole files, the raw graph, reports, vocabulary lists, or saved conversations into context. Read architecture reports only for an architecture task that needs them.
- Keep the Husky pre-commit hook. It checks staged file sizes with its existing exclusions, runs `graphify update .`, then runs `graphify cluster-only . --no-label --no-viz`. The hook also uses local analysis. If the Graphify launcher cannot run, use the installed interpreter recorded in `graphify-out/.graphify_python` and pass the same arguments to `python -m graphify`.
- The installed CLI's `graphify update .` is code-only and preserves existing semantic content. It does not accept `--code-only`. Do not run semantic extraction or LLM labeling as routine maintenance.
- When a graph query produces a reusable finding, save a concise note with symbols, source references, conclusion, and outcome (`useful`, `dead_end`, or `corrected`). Target 150 words or fewer; never save full prompts, transcripts, source dumps, or tool logs. Inspect only relevant notes or short lessons on later tasks.
- Treat `graphify-out/` as ignored local output. Do not stage graphs, reports, memory, caches, or backups unless explicitly requested. Keep dependency and generated-output folders excluded from indexing.
- Graph construction cost and Codex conversation usage are different. Do not claim measured token savings without a comparison; a graph query is useful when it reduces subsequent exploration.
- Explicit user requests to use Graphify take precedence. When `/graphify` is invoked, follow the installed skill for the requested operation.

## Stack

- Nx + Yarn Classic workspaces. The Vite/React monitor displays captured deliveries, policy results, broker resources, and AI chat. The NestJS API ingests reports and persists history in MongoDB via Mongoose. Azure Service Bus and AWS SQS/SNS provisioning and Gemini chat run on the backend. The independent .NET 10 example publishes and consumes messages and reports capture events.
- Strict TypeScript; no path aliases in root configs. Use `.nvmrc` for Node; see `tsconfig.base.json`.
- Routing: `react-router`; server state: `@tanstack/react-query`; UI state: React hooks/context (`apps/monitor/src/app/providers.tsx`).
- Styling: `tailwindcss`, `class-variance-authority`, `clsx`, `tailwind-merge`; primitives include `@radix-ui/react-dialog` (`apps/monitor/package.json`).
- Testing: `vitest`, `@testing-library/react`, `jsdom` (monitor), `jest` + `@swc/jest` (backend), `@playwright/test` (browser).
- Builds: Nx orchestrates `vite` (monitor) and `webpack` (backend); see [README.md](README.md) for setup and configuration.

## Commands

- `yarn dev` — serve backend and monitor together.
- `yarn build` — `nx run-many -t build`.
- `yarn test` — `nx run-many -t test`.
- `yarn lint` — `nx run-many -t lint`.
- `yarn typecheck` — `nx run-many -t typecheck`.
- `yarn graph:update` — `graphify update .` (Manual local code-only index refresh; Husky rebuilds the graph before commits).
- `yarn verify` — Run Nx lint, typecheck, test, and build targets.
- `yarn test:backend` / `yarn test:monitor` — Run the respective project's tests.
- `yarn playwright install chromium` and `yarn test:e2e` — Run the Playwright browser suite with mocked APIs.
- `yarn test:brokers` / `yarn test:csharp` — Run live integration checks with the Docker services described in the README. The C# check also requires the .NET SDK.
- `node --test tools/manage.test.cjs` — Verify the workspace management script, as CI does.
- `yarn prettier --check <files>` / `yarn prettier --write <files>` — Check or format only changed files.
- `yarn check --integrity` / `yarn audit --groups dependencies --summary` — Check the install and review production dependency advisories. The audit requires registry access.

## Conventions

- Register lazy feature routes in `apps/monitor/src/app/app.tsx`; page entry points live in `features/<feature>/index.tsx`.
- Feature entry points compose pages in `index.tsx`; use `components/` for presentation, `api/hooks.ts` for server state, and `lib/` for pure domain helpers. Separate list and detail features consistently (`messages`/`message-detail`, `policies`/`policy-detail`).
- Keep page selection and form state local; pass data, pending flags, and actions into child components. Use shared `PageHeader`, `PageSection`, `BackLink`, and `PageState` from `components/common/Page.tsx` for common presentation.
- Prefer feature-local `api/hooks.ts` for new requests, following `apps/monitor/src/app/features/policies/api/hooks.ts`; shared tracking hook signatures remain in `apps/monitor/src/app/hooks/api/tracking-messages.ts`.
- Give queries stable keys, guard dependent queries with `enabled`, and invalidate affected queries after mutations. Reuse domain mutation hooks across list pages and chat previews so all callers refresh the same cache.
- Keep the application shell in `components/layout/`; labels, page titles, and active-route matching are shared through `lib/navigation.ts`.
- Put HTTP requests and response validation in the shared `apiClient`; preserve `ApiError` handling and Zod parsing (`apps/monitor/src/app/lib/api-client.ts`).
- Test query hooks with a fresh QueryClient, retries disabled, mocked apiClient, and `renderHook`/`waitFor`; see `apps/monitor/src/app/hooks/api/__tests__/tracking-messages.test.tsx`.
- Keep backend startup in `src/bootstrap/`, environment configuration in `src/app/config/`, and MongoDB setup in `src/app/database/`. `main.ts` handles only process startup and fatal errors; `AppModule` composes modules.
- Shared backend request infrastructure belongs in `common/http/`; shared logging belongs in `common/logging/`. Domain modules retain their own controllers, services, DTOs, schemas, and tests.
- Preserve backend URI versioning, serialization, CORS, and DTO validation: unknown fields are rejected. Production and HTTP contract tests use `apps/backend/src/bootstrap/configure-application.ts`.
- Follow Nx module boundaries and React lint presets; Prettier specifies single quotes (`eslint.config.mjs`, `apps/monitor/eslint.config.mjs`, `.prettierrc`). Backend and monitor projects can import shared libraries, and browser tests may depend on the monitor and shared code. Shared libraries have no application dependencies.

## Engineering standards

- Use domain names consistent with the HTTP contracts, schemas, and UI. Name types and components for their responsibility and functions for their action. Include units in names such as `deadlineMs` where a unit matters. Prefer explicit inputs and outputs, narrow types, and immutable values when practical. Keep control flow focused and comments reserved for intent or constraints the code cannot express.
- Keep one reason to change per component, function, or service. Compose focused collaborators and depend on the interfaces their callers need. Preserve behavior when substituting implementations. Extend through existing seams when requirements vary. Extract shared rules only where they have the same meaning and reason to change. Apply SOLID without speculative interfaces, inheritance, or arbitrary size limits.
- Follow inward dependencies. Routes and controllers adapt input and call feature hooks or application services. Keep business calculations pure where practical. Inject infrastructure at the service boundary and keep MongoDB queries, broker SDKs, Gemini, and HTTP details with their adapters. Keep startup and module composition at the edge. Avoid cross-feature internals and dependency cycles.
- Import cross-project shared code through `@e2e-monitor/entities`. Keep the library browser-safe and independent of both apps, persistence, SDKs, and UI frameworks. The backend and monitor communicate over versioned HTTP, and browser specs exercise the monitor through its UI and HTTP fixtures. Avoid app-to-app source imports.
- Validate at the trust boundary and preserve authorization, least privilege, DTO constraints, and typed error contracts. Keep secrets server-side and out of logs, client bundles, fixtures, and version control. Preserve replay and ordering guarantees, timeouts, retry budgets, and data integrity when changing persistence or external integrations. Log actionable context without exposing credentials or payloads.
- Protect observable behavior with focused characterization tests before risky refactors and regression tests for defects. Use deterministic unit tests for pure rules, HTTP contract tests for boundary behavior, and browser or live broker tests for workflows that need them. Cover meaningful invalid inputs, retries, and dependency failures. Use red-green-refactor for new behavior where practical. Keep tests independent of clock, network, and order unless the test explicitly exercises them.
- Make small, reversible changes with a concrete reason. Preserve existing behavior and user changes. Obtain explicit approval before significant architecture, API, schema, migration, access-control, security-sensitive, workflow, compatibility, or dependency changes. Obtain authorization before destructive actions, commits, or pushes. Keep dependencies minimal and existing quality gates intact.
- Update the relevant README or guide when setup, contracts, or behavior change. Record consequential architectural decisions with context, alternatives, trade-offs, and consequences where appropriate. Update this guide when established boundaries or tooling change. Keep one-time findings and plans outside this file.
- Leave touched code easier to understand. Fix directly related, low-risk issues in scope and record recurring causes or deferred higher-risk work with evidence.

## Do not

- Do not run full-repository searches when the task's graph context or established file locations already narrow the scope.
- Do not add dependencies or state libraries unless requested; use the stack in `package.json`.
- Do not change public hook signatures unless the task requires it; preserve callers and hook tests.
- Do not run repo-wide formatters or autofix; format only touched files using `.prettierrc`.
- Do not rewrite unrelated components when changing a feature; keep feature-specific logic local and share only components with concrete reuse.
- Do not present mocked browser tests as real broker integration results; see `README.md` and `apps/monitor-e2e/src/`.

## File map

No root `src/`; source folders are scoped to workspace projects.

- `graphify-out/` — Local code intelligence graph storage (`graph.json`).
- `apps/monitor/src/app/components/` — Shared UI primitives, layout, and table components.
- `apps/monitor/src/app/components/layout/` — Application sidebar, navigation, and site header.
- `apps/monitor/src/app/features/` — Feature pages with local components and API hooks.
- `apps/monitor/src/app/hooks/` — Shared UI hooks and tracking message queries.
- `apps/monitor/src/app/lib/` — API client, schemas, configuration, and formatting helpers.
- `apps/monitor/src/app/types/` — Shared frontend data table type definitions.
- `apps/backend/src/app/` — NestJS domain modules, controllers, services, DTOs, and tests.
- `apps/backend/src/bootstrap/` — Nest startup and shared HTTP configuration.
- `apps/backend/src/app/config/` — Environment validation, typed settings, and AI broker metadata.
- `apps/backend/src/app/database/` — Named MongoDB connection setup.
- `apps/backend/src/app/common/http/` and `common/logging/` — Shared HTTP providers and logger.
- `apps/monitor/src/assets/` — Static monitor assets, separate from application code.
- `apps/backend/src/assets/` — Static backend assets, separate from application code.
- `libs/shared/entities/src/lib/` — Shared message and E2E domain type definitions.
- `apps/monitor-e2e/src/` — Playwright browser scenarios covering dashboard feature flows.

## Quality gates and definition of done

- Run `yarn verify` for workspace lint (including Nx module boundaries), strict type checking, the standard test targets, and builds. Run the changed-file Prettier check and `git diff --check`. Complete the Graphify refresh and query required after implementation. Run the additional browser, live integration, or tooling checks relevant to the change.
- Review the diff for public contract compatibility, dependency direction and cycles, simpler control flow, duplicated rules, security and error paths, and regressions. Use the existing lockfile and tooling. Evaluate dependency and security checks relevant to changed packages or trust boundaries without inventing blanket metric thresholds.
- Finish when the implementation preserves expected behavior, relevant tests cover changed cases, applicable gates pass, and documentation and agent instructions reflect the result. Record the exact failed or unavailable checks, whether they predate the change, and the remaining uncertainty. Preserve tests and errors during verification.
