## 1. Backend dependencies

- [x] 1.1 Export the current GraphQL schema to a scratch file (strawberry-django's `export_schema` management command, or `strawberry export-schema`) as the baseline for 1.3. Verify: the file exists and contains `deck(size: Int!)`
- [x] 1.2 Read the changelogs for `gunicorn` 27 and `strawberry-graphql-django` 0.94–0.97 and note any breaking item that touches this project's usage. Verify: the notes are written down, ready for the commit message
- [x] 1.3 Widen the ranges in `src/backend/pyproject.toml` to admit every latest release (`django`, `strawberry-graphql-django`, `psycopg`, `gunicorn`, `pyyaml`, `pytest`, and any other with a newer version), keeping the major-version caps and, for 0.x packages, the minor-version caps. Run `uv lock --upgrade`. Verify: `uv tree --outdated --depth 1` reports nothing outdated
- [x] 1.4 Re-export the schema and diff it against 1.1. Verify: no diff, or every difference is fixed in code until there is none
- [x] 1.5 Move both `python:*-slim` stages in `src/backend/Containerfile` to the current stable Python. Verify: the image builds and `pytest` passes inside it (Tilt's backend test button, or `docker run … pytest`)

## 2. Frontend dependencies and base images

- [x] 2.1 Read the `happy-dom` 21 changelog. Bump every package in `src/frontend/package.json` to its latest version (`npm install <pkg>@latest` for each) and regenerate `package-lock.json`. Verify: `npm outdated` prints nothing
- [x] 2.2 Move the `build` stage of `src/frontend/Containerfile` to the Playwright image tag that matches the new `@playwright/test`. Check its Node major (`docker run --rm <image> node --version`), move the `bundle` stage to `node:<that major>-slim`, and update the comment that says the two must match. Verify: both stages build
- [x] 2.3 Run the unit and browser suites in the new image. Verify: `npm run test` and `npm run test:e2e` both pass with no new warnings

## 3. CI and toolchain versions

- [x] 3.1 Bump every `uses:` action in `.github/workflows/ci.yml` to its latest major, and check the pinned kind version against the latest release. Verify: `grep 'uses:' .github/workflows/ci.yml` shows only current majors
- [x] 3.2 Commit groups 1–3 as the dependency refresh, with the changelog notes from 1.2 and 2.1 in the message. Verify: `git log -1` shows a commit that contains no `.ts` file

## 4. TypeScript toolchain

- [x] 4.1 Add `typescript`, `vue-tsc`, `@vue/tsconfig` and `@types/node` as dev dependencies, and add the `typecheck` script (`vue-tsc --build`). Verify: `npm run typecheck` runs (it may fail until group 5 is done)
- [x] 4.2 Create `tsconfig.json` (references only), `tsconfig.app.json`, `tsconfig.vitest.json` and `tsconfig.node.json` as design Decision 5 describes, all with `strict: true`, plus `env.d.ts` declaring `ImportMetaEnv.VITE_API_URL` and the `*.vue` module shim if `vue-tsc` needs one. Verify: `npx vue-tsc --build --listFiles` shows each file in exactly one project
- [x] 4.3 Rename `vite.config.js` → `vite.config.ts` and `playwright.config.js` → `playwright.config.ts`, type them, and change the Vitest `include` to `src/**/*.test.ts`. Verify: `npm run dev` serves the app and the node project type-checks

## 5. Migrate the source

- [x] 5.1 Convert `src/lib/graphql.js` to a generic `graphql<TData, TVariables>()` (design Decision 6), with `GraphQLRequestError.code` as a literal union. Verify: its callers' tests still pass
- [x] 5.2 Convert `src/lib/` (`checking`, `clientId`, `device`, `editable`, `stats`) and their tests to `.ts`. Verify: `npm run test` passes and `npm run typecheck` reports no errors from these files
- [x] 5.3 Convert `src/lib/keyboard/` (`layout`, `board`, `kedmanee`, `qwerty`, `index`) and their tests to `.ts`, with exported types for a layout, key, cell and kind. Verify: the keyboard tests pass and the keyboard files type-check cleanly
- [x] 5.4 Convert `src/i18n.js` and its test to `.ts`, typing the messages from `en.json` (Decision 9, falling back to untyped keys if needed). Convert `src/locales/__tests__/keys.test.js`. Update `docs/translation.md`, which names these files. Verify: the i18n tests pass and the i18n files type-check cleanly (a misspelled `t()` key cannot be made a type error; see Decision 9)
- [x] 5.5 Convert `src/stores/` (`settings`, `stats`, `exercise`, `translation`) and their tests to `.ts`. Each query gets its response interface, and state strings become unions (Decision 7). Record each latent defect the compiler finds, such as `exercise.language`, and fix it minimally (Decision 11). Verify: the store tests pass and the store files type-check cleanly
- [x] 5.6 Convert every component and `App.vue` to `<script setup lang="ts">`, with type-based `defineProps`/`defineEmits` (Decision 8), and convert the three component tests. Verify: the component tests pass and `npm run typecheck` reports zero errors overall
- [x] 5.7 Rename `src/main.js` → `src/main.ts` and update `index.html`. Verify: `npm run build` produces `dist/`, and `npm run preview` serves a working page
- [x] 5.8 Convert `e2e/fixtures.js` and every `e2e/*.spec.js` to `.ts`, changing only annotations (see Risks). Verify: `npm run test:e2e` passes, and `git diff -M --stat` shows the e2e files as renames
- [x] 5.9 Confirm that no `.js` file is left in the frontend tree. Verify: `find src/frontend -name '*.js' -not -path '*/node_modules/*' -not -path '*/dist/*'` prints nothing

## 6. Wire the type check into Tilt, CI and the docs

- [x] 6.1 Update the `Tiltfile` live-update syncs to `vite.config.ts` and `playwright.config.ts`, add syncs for the tsconfig files, and add a typecheck `cmd_button` next to the unit-test one. Verify: after a full rebuild of the frontend resource, the button runs `npm run typecheck` in the pod and passes
- [x] 6.2 Add a `typecheck` job to `.github/workflows/ci.yml` that runs `npm run typecheck` in `${IMAGE}:${TAG}-test`, and add it to `publish.needs`. Verify: the job appears in the workflow graph, and a local `docker run … npm run typecheck` against the test image passes
- [x] 6.3 Update `docs/development.md` (test commands: add `npm run typecheck`), `specs/tech-stack.md` (TypeScript in the stack, plus the file tree), and `specs/roadmap.md` (`vite.config.ts`). Verify: `grep -rnE '\.js\b' docs specs Tiltfile` matches no frontend file that has been renamed

## 7. Integration

- [x] 7.1 Run the whole stack under Tilt from a fresh frontend build and practise one exercise end to end: hear the audio, type, check, advance. Verify: no console errors, and the behaviour is the same as on `main`
- [x] 7.2 Push the branch and confirm that every CI job is green: chart, pytest, typecheck, vitest, playwright, smoke. Verify: the PR's check list
- [x] 7.3 Run `openspec validate typescript-and-dependency-refresh --strict`. Verify: it passes

## Workflow follow-up

- Archive the change with `/opsx:archive` after the PR merges.
