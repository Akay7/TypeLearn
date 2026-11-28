## Context

See proposal.md for the motivation. The facts that shape the approach:

- The frontend is Vue 3 `<script setup>` components and Pinia setup stores. It
  has no JSDoc types, so there is nothing to convert from: every type is written
  fresh.
- Two stores call the API through one helper: `exercise` and `translation` both
  go through `src/lib/graphql.js`. That helper is the only place where untyped
  JSON enters the app.
- CI runs the unit suite and the browser suite inside the frontend `-test`
  image, which is the `build` stage of `src/frontend/Containerfile`. The
  `bundle` stage builds `dist/` on a plain Node base. Tilt runs the dev server
  from the `build` stage and has buttons that run `npm run test` and
  `npm run test:e2e` in the pod.
- The Playwright image tag has to match `@playwright/test` exactly. The
  `bundle` stage is meant to run the same Node major as that image.
- Vite and Vitest run `.ts` through their own transform and never type-check.
  Without an explicit `vue-tsc` step, the migration would add type annotations
  that nothing enforces.

## Goals / Non-Goals

**Goals:**
- Every frontend source, test, e2e spec, and config file is TypeScript, and
  type-checks under `strict`.
- Data entering from the API is typed once, at the boundary, and the stores and
  components inherit those types.
- Dependencies and base images are at their latest releases, with the full
  backend, unit, browser, and smoke suites passing on them.

**Non-Goals:**
- Generating types from the GraphQL schema. That needs a schema-export step that
  connects the backend and frontend builds, and it deserves its own change.
- A linter or formatter (ESLint, Prettier). Neither exists today, and adding
  one is a separate decision.
- `noUncheckedIndexedAccess` and the other options beyond `strict`. They can be
  turned on later, once the baseline is green.
- Refactoring. Code moves to TypeScript in the shape it already has.
- Typing the backend. Python type checking is out of scope.

## Decisions

### 1. Dependencies first, TypeScript second, as separate commits
Bump everything, get every suite green, commit. Then migrate. If the bump
breaks something, the failure points at the bump and not at a type annotation,
and the migration is written against the APIs we will actually ship.
*Alternative:* one interleaved commit. Rejected because a regression would be
impossible to attribute.

### 2. Majors are taken, and their changelogs read
"All dependencies" includes `happy-dom` 21, `gunicorn` 27, and
`strawberry-graphql-django` 0.97. Before each of these bumps, read its changelog
and record anything relevant in the commit message. For
`strawberry-graphql-django`, also diff the exported schema
(`manage.py export_schema` or equivalent) before and after the bump. The proposal
treats any schema change as a regression, and pytest alone would not show a
change in field nullability or naming. The version ranges in `pyproject.toml`
keep their current shape: a major-version cap, with a minor-version cap for
0.x packages.

### 3. Base images follow the libraries
- The `build` stage moves to `mcr.microsoft.com/playwright:v<@playwright/test version>-noble`.
- The `bundle` stage moves to `node:<N>-slim`, where N is the Node major that
  Playwright image ships. Check it with `node --version` inside the image rather
  than assuming it.
- Both backend stages move to `python:<current stable>-slim`.
  `requires-python` stays `>=3.12`, because the project does not need the newer
  floor.
- `nginx:alpine` stays unpinned, as it is today.
- GitHub Actions move to their latest majors. The Tilt install script and the
  kind version that CI pins also get checked.

### 3a. TypeScript is pinned to 6.0, the one exception to "latest"
`typescript` is `~6.0.3`, not the latest 7.x. TypeScript 7.0 is the native Go
compiler, and it has no JS compiler API (`createProgram`, `lib/tsc`), which
vue-tsc depends on. vue-tsc 3.3.14, the latest, crashes on startup against it.
Under TS 7, `.vue` files can only be checked through TS 7.1's content mappers
(in beta) plus a Vue content mapper that has not been merged yet
(vuejs/language-tools#6170).
*Alternatives:* use TS 7 for `.ts` and TS 6 under vue-tsc for `.vue`, which
means two compilers and two configs to keep in step; or use TS 7 and leave
`.vue` files unchecked, which gives up checking props, emits and templates.
Moving to TS 7.1 is a follow-up, once vue-tsc or its successor supports it.

### 4. A complete migration with no `allowJs` phase
Rename and type every file in one pass. With about 6k lines the cost is modest,
and a mixed codebase would need `allowJs`/`checkJs` scaffolding that we would
only delete later. Import specifiers stay extensionless, as they are now, under
`moduleResolution: "bundler"`, so renaming a file changes no import line.
*Alternative:* migrate incrementally behind `allowJs`. Rejected because the
codebase is small enough that the intermediate state costs more than it saves.

### 5. tsconfig layout: the `create-vue` arrangement
The root `tsconfig.json` has only `references` to three projects:
- `tsconfig.app.json` covers `src/**` (no tests) and `env.d.ts`, and extends
  `@vue/tsconfig/tsconfig.dom.json`.
- `tsconfig.vitest.json` covers `src/**/__tests__/**` and extends the app
  config, adding Vitest's types.
- `tsconfig.node.json` covers `vite.config.ts`, `playwright.config.ts`, and
  `e2e/**`, with Node types.

All three set `strict: true` and `noEmit`. The split exists because each group
runs in a different global environment (browser DOM, happy-dom under Vitest,
Node). One config would let browser code call Node APIs without an error.
`env.d.ts` declares `ImportMetaEnv` with `VITE_API_URL`, so the
`import.meta.env` read in `graphql.ts` is typed.

### 6. A typed GraphQL helper, with hand-written response types
`graphql<TData, TVariables = Record<string, never>>(query, variables): Promise<TData>`.
Each query constant sits next to the interface for its `data` shape, in the
store that owns the query. The response types describe what the query selects,
not the full schema type, so a field that is not selected cannot be read by
mistake. `GraphQLRequestError.code` becomes a string-literal union of the codes
the schema actually emits, plus `null`.
*Alternative:* `graphql-codegen` against the Strawberry schema. Deferred (see
Non-Goals) because the project has only a few queries, and codegen adds a build
step that runs across both halves of the stack.

### 7. State strings become unions
Values that are only described in comments today become literal union types:
`'loading' | 'ready' | 'error' | 'empty'`, the `'correct' | 'incorrect' | null`
verdict, and keyboard kinds such as `'char'`. This is most of what strict typing
buys in this codebase: an impossible state becomes a compile error.

### 8. Components use type-based `defineProps` and `defineEmits`
Write `defineProps<{ … }>()` with `withDefaults` where a default exists, and
`defineEmits<{ … }>()`. Do not use the runtime-object form. Vue derives the
runtime validation from the types, so the two cannot disagree.

### 9. Locale messages are typed from `en.json`
`createI18n` is given `MessageSchema = typeof en`, and `DefineLocaleMessage` is
augmented with it, so every component's `t('…')` gets editor completion from
the English catalog. This decision is about convenience and changes no
behaviour.
*Finding during implementation:* this gives completion, not checking. vue-i18n
11's `t()` accepts any string next to the schema's keys, so a misspelled key
still compiles, whether it goes through `i18n.global.t`,
`useI18n<{ message: MessageSchema }>()`, or the global scope. Turning a typo
into an error would mean wrapping `t` in every component, which is a refactor
this change rules out. `keys.test` still guards the catalogs. A component's
keys stay unchecked, as they were before.

### 10. The type check is its own CI job, and it runs in the test image
`npm run typecheck` runs `vue-tsc --build`. In CI it is a job next to `vitest`
that runs inside `${IMAGE}:${TAG}-test`, so it checks against the installed
`node_modules` that ships, as the existing "Tests run inside the artifact that
was built" requirement asks. The `publish` job adds it to `needs`. Tilt gets a
matching button. The `build` script stays `vite build`, so the `bundle` stage
does not need `vue-tsc`, and a type error fails CI instead of the image build.
*Alternative:* `"build": "vue-tsc -b && vite build"`. Rejected because the
image build would fail with a type error, which tells you less than a named CI
job does, and the bundle would take longer to build.

### 11. Defects found by the compiler are fixed minimally and called out
Strict mode will find real latent bugs. One is already visible:
`fetchDeck` reads `exercise.language`, which the deck query does not select.
Each one gets the smallest fix that keeps the current behaviour, and a line in
the commit message. In the `language` case, that means typing it as absent and
passing `undefined` explicitly, not adding the field to the query.

## Risks / Trade-offs

- [A dependency major changes behaviour that no test covers] → Read the
  changelogs (Decision 2), diff the schema, and run the Tilt smoke test as well
  as CI.
- [Node in the Playwright image and Node in the `bundle` image drift apart] →
  Decision 3 picks N by checking the Playwright image, and a comment in the
  Containerfile says the two must match.
- [The e2e specs are rewritten, so an e2e failure could come from the rename
  rather than from the app] → Rename and type the e2e files, but keep their
  bodies verbatim apart from annotations. Review `git diff -M` for anything
  beyond types.
- [Strict typing tempts people to use `as` casts to silence errors] → Allow
  casts only at the JSON boundary in `graphql.ts` and on DOM event targets, and
  require a comment on each. Do not use `any` without a comment saying why.
- [Tilt's live-update syncs only copy files] → A pod keeps a deleted `.js` file
  until it is rebuilt. After the rename, rebuild the frontend image once, rather
  than trusting the sync.

## Migration Plan

This is a developer-facing change, and the deployed artifact is equivalent.
Rollback means reverting either commit on its own, since Decision 1 keeps them
separate. After pulling, developers run `npm ci` and do a full rebuild of the
Tilt frontend resource once.
