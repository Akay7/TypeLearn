## Why

The frontend is about 6,000 lines of untyped JavaScript: 25 modules, 9 Vue
components, and the e2e suite. Its data crosses three boundaries, and nothing
checks any of them: the GraphQL responses, the Pinia stores, and the props that
components pass each other. A renamed field or a misspelled status string
surfaces only when a test happens to cover it, or when a learner runs into it.
TypeScript makes these boundaries explicit and lets the compiler catch drift.

Every pinned dependency also has a newer release, on both sides of the stack.
Moving the code to TypeScript touches every frontend file and the toolchain
anyway, so this is a good time to refresh the dependencies. Doing it first means
the migration is written against the versions we will actually run, and the
dependency bump gets verified by the same full test pass.

## What Changes

- **Dependencies, frontend:** bump every package in `src/frontend/package.json`
  to its latest release. This includes a major bump of `happy-dom` (20 → 21).
  Regenerate `package-lock.json`.
- **Dependencies, backend:** bump every package in `src/backend/pyproject.toml`
  to its latest release and widen each version range to admit it. This includes
  `gunicorn` 26 → 27 and `strawberry-graphql-django` 0.93 → 0.97, which is
  pinned per minor version because 0.x minors can break things. Regenerate
  `uv.lock`.
- **Base images and toolchain:** move the Playwright image tag to the new
  `@playwright/test` version, which must match it. Move the Node base image to
  the Node major that Playwright image ships. Move the Python base image to the
  current stable Python. Bump GitHub Actions to their latest majors where newer
  ones exist.
- **TypeScript:** convert every `.js` file in `src/frontend/` to `.ts`. That
  covers `src/`, `e2e/`, `vite.config`, and `playwright.config`. Convert every
  `<script setup>` to `<script setup lang="ts">`, with typed
  `defineProps`/`defineEmits`. Add `typescript`, `vue-tsc` and `@vue/tsconfig`,
  and a `tsconfig` that uses strict mode. Hand-write the GraphQL response types
  next to the queries that use them.
- **Type check as a gate:** a new `npm run typecheck` script runs `vue-tsc`. It
  runs in CI next to the unit suite, so a type error fails the run the same way
  a failing test does.
- References to `.js` paths move to `.ts`: the Tiltfile live-update syncs,
  `index.html`, the Vitest `include` glob, and the docs and background specs
  that name files.
- No user-visible behaviour changes. If the compiler finds a real defect, the
  fix is the smallest one that keeps the current behaviour and gets its own
  note in the commit.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `continuous-integration`: every run now also type-checks the frontend, and a
  type error fails the run.
- `local-dev-environment`: the repository-layout requirement names
  `vite.config.ts` instead of `vite.config.js`.

## Impact

- **Code:** every file under `src/frontend/src/` and `src/frontend/e2e/`, both
  frontend config files, and `index.html`. There is no backend code change
  beyond whatever the dependency bumps require.
- **Dependencies:** `package.json`, `package-lock.json`, `pyproject.toml`,
  `uv.lock`.
- **Infrastructure:** both Containerfiles (base image tags), `Tiltfile` (sync
  paths), and `.github/workflows/ci.yml` (typecheck step, action versions).
- **Docs:** `docs/development.md`, `docs/translation.md`, `specs/tech-stack.md`,
  and `specs/roadmap.md`, wherever they name `.js` files or commands.
- **API:** none. The GraphQL schema does not change. If the
  `strawberry-graphql-django` bump changes the schema, the backend suite will
  catch it, and that counts as a regression to fix, not as accepted drift.
