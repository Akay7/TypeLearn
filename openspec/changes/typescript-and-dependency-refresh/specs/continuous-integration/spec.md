## MODIFIED Requirements

### Requirement: Every change is tested automatically
The repository SHALL run its test suites automatically on every pull request and
on every push to the main branch, so that a break is found by the project rather
than by the next person to run the tests by hand. A run SHALL cover the backend
tests, the frontend type check, the frontend unit tests, and the frontend browser
tests.

#### Scenario: A pull request is checked
- **WHEN** a pull request is opened or updated
- **THEN** the backend pytest suite, the frontend type check, the frontend unit
  suite, and the frontend browser suite all run, and their results are reported
  on the pull request

#### Scenario: A failing test fails the run
- **WHEN** any of those suites fails
- **THEN** the run is marked failed, rather than reporting success on a partial
  result

#### Scenario: A type error fails the run
- **WHEN** the frontend source, its tests, or its configuration contain a type
  error, even one no test exercises
- **THEN** the type check fails and the run is marked failed, so a change that
  type-checks only on the author's machine cannot merge

#### Scenario: Superseded runs do not pile up
- **WHEN** a new commit is pushed to a branch whose run is still in progress
- **THEN** the earlier run is cancelled, so the reported result belongs to the
  current commit

#### Scenario: The browser suite needs no services
- **WHEN** the frontend browser suite runs in CI
- **THEN** it runs without a database, without an ingested corpus, and without
  the backend, because it stubs what it needs
