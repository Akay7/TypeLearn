## MODIFIED Requirements

### Requirement: Repository layout
The repository SHALL keep backend and frontend under `src/`, with corpus and generated data under an ignored `data/` directory at the repository root.

#### Scenario: Locating the backend
- **WHEN** a developer looks for Django code
- **THEN** it is under `src/backend/`, alongside `pyproject.toml` and `manage.py`

#### Scenario: Locating the frontend
- **WHEN** a developer looks for Vue code
- **THEN** it is under `src/frontend/`, alongside `package.json`, `tsconfig.json` and `vite.config.ts`
