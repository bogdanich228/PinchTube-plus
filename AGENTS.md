# AGENTS.md — PinchTube

## Permanent architecture rules

PinchTube is a modular Fastify and React application for media-library
management and video playback. The repository structure is the source of truth.
Before changing code, inspect the affected implementation as well as
`README.md`, `REFACTORING.md`, and this file. New functionality must extend the
existing architecture; it must not recreate removed legacy modules or introduce
parallel structures.

Priorities are correctness, backward compatibility, separation of concerns,
maintainability, performance, and avoiding technical debt. Keep changes small
and scoped; do not fold independently owned subsystems back into monoliths or
perform unrelated refactors.

### Project layout and dependency direction

- `server/src/index.ts` and `server/src/app/` are the backend composition
  root: application construction, route registration, lifecycle and global
  infrastructure coordination.
- `server/src/routes/` is the Fastify HTTP adapter layer.
- `server/src/modules/<domain>/` holds domain services, repositories, types and
  domain-local helpers. Scanner persistence is in
  `modules/library/scanner/scan-persistence.ts` and is a repository-equivalent
  exception because it owns scanner persistence.
- `server/src/db/` owns the SQLite client, schema bootstrap and migrations.
- `server/src/library/` and `server/src/media/` contain their established
  metadata, scanner-management, file and media infrastructure responsibilities.
- `web/src/app/` owns frontend bootstrap, providers, routing and application
  shell composition. `web/src/features/` owns product features. `web/src/shared/`
  owns genuinely reusable API transport/contracts, UI, theme and utilities.
- `web/src/shared/i18n/` owns locale selection, typed message catalogues and
  locale-aware formatting. Features must not introduce their own locale state,
  browser-language detection or translation maps.
- `web/src/styles/app.css` is the ordered stylesheet entrypoint; `styles/`
  holds the domain stylesheets it imports.

Dependencies normally flow from composition to routes/features, from routes to
domain services, and from services to repositories. Repositories may use the
database layer but never routes or services. Domain modules never import HTTP
handlers or the composition root. Database infrastructure never imports routes
or domain modules. Avoid cycles in every layer.

The frontend `app` layer may compose features. `shared` must not depend on
`app` or feature implementations. A feature must not depend on `app`;
cross-feature imports need a concrete ownership reason and should remain narrow.
The established auth and queue contexts, watch-page coordination, and reusable
library video UI are intentional examples, not a reason to create a general
feature-to-feature dependency layer.

### Backend rules

Routes receive and validate HTTP input, enforce route-level authorization,
invoke existing domain operations, and construct protocol responses. They must
not import SQLite/database infrastructure directly or contain SQL. Preserve
existing request/response shapes, status codes, auth, CSRF, visibility and
authorization behavior.

Services own business rules and coordination. Repositories own SQL,
transactions and storage operations. Use the existing SQLite access layer,
parameterized queries, migrations and transaction behavior. Do not create an
additional database connection, alter schema/migrations, or move SQL into a
route without explicit approval.

`app/lifecycle.ts` may access the database client only to close it during
graceful shutdown. Scanner persistence, media cache, FFmpeg/transcoder and
library-management infrastructure retain their current ownership; do not mix
them with HTTP, user-management, or unrelated domain logic. The composition
root wires subsystems and starts/stops services; it does not acquire business
rules.

### Frontend rules

Features keep their own components, hooks, types and helpers unless reuse is
real. Page components compose UI and feature coordination; extract a component,
hook or service only when it has an independent responsibility. Do not create
one merely to reduce file length; there is no arbitrary line-count rule.

Use `shared/api/client.ts` for JSON API transport. `shared/api/types.ts` is a
contract/type module, not a network compatibility facade. The sole direct
`fetch` exception is `features/downloads/offline.ts`, whose streaming browser
cache download requires `AbortSignal` and response-body access.

All new user-visible frontend text, including accessible names, placeholders,
empty states and notifications, must use typed `useI18n()` keys. User-provided
metadata and API identifiers remain verbatim. Locale choice is browser-local;
do not add it to backend settings or identify languages with flags.

### Localization workflow

Localization work may be performed incrementally by language, feature area, or
message batch. Preserve valid partial implementations; do not discard completed
translations merely because the entire localization phase cannot be finished in
one task. Save completed batches before moving to the next batch.

The supported locales are English (`en`), Russian (`ru`), Kazakh (`kk`),
Ukrainian (`uk`), Spanish (`es`), French (`fr`), Belarusian (`be`), and German
(`de`). Preserve the existing system-default selection and English fallback.
During an explicitly ongoing localization phase, untranslated keys may
temporarily fall back to English. Track missing translations separately and
never report fallback values as completed translations.

Bulk updates to translation catalogues are permitted within the existing i18n
subsystem. Preserve typed keys, interpolation parameters, pluralization rules,
locale-aware formatting, and user-provided metadata. Use natural translations
appropriate to the UI context; identical values across languages are acceptable
when linguistically correct, not as a substitute for translation.

When implementation is requested, make concrete changes rather than stopping
at inventory or planning. If the full task cannot be completed, retain valid
changes and report completed work, remaining keys or languages, and blockers.
Restrictions on running automated checks do not prohibit implementation.
Report unexecuted checks separately; do not revert valid changes solely because
those checks cannot be run. Do not claim unverified behavior is verified.

### Player and styles

The player remains owned by `features/player/`: one primary video element,
single-source playback state, no duplicate HLS instance, and cleanup for every
listener/timer. Reuse the existing player components and hooks. Do not alter
playback, buffering, HLS, quality or progress algorithms for unrelated work.

Preserve `styles/app.css` import order, tokens, light/dark themes and responsive
behavior. Put CSS in the appropriate existing stylesheet; do not introduce a
new styling system, broad inline styles, or unnecessary `!important`.

`styles/app.css` remains the sole ordered CSS entrypoint. Styles are owned by
the nearest stable subsystem: `layout-shell`, `layout-account` and
`layout-responsive` own application-shell structure; `player-surface`,
`player-overlays`, `player-timeline`, `player-controls` and
`player-feedback` follow the existing player component boundaries. Keep those
imports in their current sequence: cascade-sensitive rules and media queries
may intentionally be in sequential modules rather than co-located by name.
Feature styles retain their feature owner. Remove a selector only with evidence
from component use and runtime/dynamic-class review, not a literal text search.

### Contracts, quality and security

Reuse existing TypeScript types and imports. Do not use `any`, `@ts-ignore`,
unjustified assertions, or weaker compiler settings to evade errors; use
`unknown` and validate it at boundaries. Preserve existing error-handler and
logging conventions, including contextual service logs and safe client-facing
errors. Do not disclose secrets or internal errors.

Each independent npm project must keep its generated `package-lock.json` in
the repository alongside its `package.json`. Docker build stages must copy both
files before application sources and install with `npm ci`; do not replace this
with `npm install`. Preserve build-time `devDependencies` until their existing
post-build pruning step, and update a lock-file only through a reviewed npm
resolution when its manifest changes.

Maintain public API contracts, user settings, storage formats, environment
variables, Docker volumes, authorization, CSRF and visibility checks unless a
breaking change is explicitly approved. Validate external input and avoid SQL
injection, path traversal and unsafe command execution.

### Architecture verification and review

After structural changes, run `npm run check:architecture` where the existing
server development dependencies are installed. It parses production TypeScript
and TSX with the TypeScript AST, resolves relative imports (including `.js`
TypeScript specifiers, index modules, type-only imports, re-exports and literal
dynamic imports), checks enforced boundaries, legacy paths and dependency
cycles, and exits non-zero on violations. It is intentionally not part of
startup, Docker builds, commits, or the aggregate `check` command.

Review manually what static import analysis cannot establish: whether a
cross-feature dependency has a justified ownership reason; route input
validation/authorization; SQL correctness and transaction scope; API and
storage compatibility; dynamic imports whose path is not static; path aliases
introduced in future; CSS cascade/order; runtime lifecycle and browser media
behavior.

### Change and deployment restrictions

Do not add dependencies unless existing capabilities are insufficient and the
change is justified. Do not independently change Dockerfile, Compose files,
entrypoint, volume mappings, deployment configuration, production startup, or
CI/hooks. Do not delete user data, databases, volumes or media libraries. Work
on the current branch, preserve unrelated user changes, do not create branches,
force-reset, or push without authorization.

For a completed change, report modified files, architectural location,
verification actually performed, checks not performed, and remaining risks.

## Current refactoring constraints

Any task-specific restrictions supplied by the owner (for example, not running
Node, Docker, tests, builds, lint or typecheck in a particular phase) apply only
to that task. They are not permanent architecture policy. Do not infer
permission to modify production logic, database schema, deployment settings or
public contracts from a request to document or enforce architecture.
