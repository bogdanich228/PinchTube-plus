Workflow
- Implement the requested change directly. Keep scope small; preserve unrelated user changes.
- Inspect affected files and their callers/contracts first. Expand investigation only when necessary. Read README.md or REFACTORING.md only when relevant; repository code is the source of truth.
- Prefer targeted searches and reads. Avoid repeated unchanged reads, redundant checks, broad repository scans and unrelated refactoring.
- Diagnose root causes before fixing bugs. Reuse existing implementations and state; do not create parallel systems or restore legacy modules.
- Explicit feature requests authorize necessary compatible implementation changes, including migrations. Ask before breaking contracts or making destructive changes.
Architecture
- Backend: server/src/app/ and index.ts compose the application; routes/ handle HTTP validation, authorization and responses; modules/<domain>/ own services and repositories; db/ owns SQLite and migrations.
- Services own business rules; repositories own parameterized SQL and transactions. Routes must not access SQLite directly. Repositories must not import services or routes. Domain and DB layers must not depend on HTTP or composition. Avoid cycles.
- Preserve established library/, media/, scanner persistence and lifecycle ownership. Scanner scan-persistence.ts is repository-equivalent; lifecycle may access the DB client for shutdown.
- Frontend: web/src/app/ composes features; features/ owns product logic; shared/ owns reusable infrastructure. Shared code must not import features or app; features must not import app. Keep justified cross-feature dependencies narrow.
- Use shared/api/client.ts for JSON transport and shared/api/types.ts for contracts. Preserve the existing streaming-fetch exception in features/downloads/offline.ts.
- Extract components/hooks only for independent responsibilities or real reuse, not arbitrary file-length targets.
UI, localization and playback
- Follow existing UI patterns, settings persistence, navigation, themes and responsive behavior. Reuse existing state and hooks, including visibility settings. Hidden metadata must not be deleted or overwritten.
- All new user-visible strings and accessible labels use typed useI18n() keys. Translate changed/new keys into en, ru, kk, uk, es, fr, be, de. Preserve interpolation, plurals, browser-local locale selection and English fallback. Do not translate user metadata or API identifiers. Report missing translations; never count fallback as translation. Preserve valid partial localization work.
- Keep playback owned by features/player/. Reuse player hooks and media infrastructure; maintain one active video and playback state, avoid duplicate HLS instances, clean up listeners and timers. Do not change unrelated playback algorithms.
- Keep styles/app.css as the sole ordered CSS entrypoint. Preserve import order, subsystem ownership, tokens and responsive cascade. Avoid new styling systems and unnecessary !important. Check dynamic class usage before deleting selectors.
Compatibility and safety
- Preserve API contracts, settings, authorization, CSRF, visibility, storage formats, environment variables and volumes. Use compatible migrations for requested schema changes. Validate input; prevent SQL injection, path traversal and unsafe commands.
- Use existing TypeScript contracts; no any, @ts-ignore, unjustified casts or weakened compiler settings to bypass errors. Preserve safe error handling and contextual logging; do not expose secrets.
- Avoid new dependencies unless necessary and justified. Keep npm lockfiles alongside manifests; use npm ci in Docker, preserve build-time devDependencies and update lockfiles through npm resolution when manifests change.
- Do not independently change Dockerfile, Compose, entrypoint, deployment, startup or CI/hooks. Never delete user data, databases, volumes or media. Stay on the current branch; no new branches, force resets or pushes without authorization.
Verification
- Inspect the final diff and run relevant available tests/typechecks. For structural changes run npm run check:architecture in the existing server environment. Do not add this check to startup, builds, commits or aggregate checks.
- For changed UI/API behavior verify the actual user flow, including persistence, routing, authorization, empty/error states and compatibility where relevant. Add focused regression tests for bugs.
- Prefer Docker Compose for integration/build verification when available. If Docker, Node or npm is unavailable, check availability once, continue useful implementation and report blocked checks. Do not repeatedly retry unchanged failures or claim unexecuted checks passed.
- Task-specific restrictions override verification steps for that task only. Do not infer permission to modify production logic from documentation-only requests.
- Report concise changes, relevant files, checks actually run, blockers and remaining risks. Distinguish implementation from verified behavior.