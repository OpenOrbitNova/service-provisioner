# Service Provisioner

Automates creating new repositories under `OpenOrbitNova`, scaffolding code and CI/CD pipelines, protecting `Development` / `Release` / `master`, provisioning a Coolify project + UAT Docker app on port `80`, and wiring `COOLIFY_UAT_WEBHOOK_URL` + `COOLIFY_API_TOKEN` secrets automatically when a PR is merged to `master`.

## Usage

1. Create a branch from `master` (never commit directly to `master`).
2. Edit **`service.yaml`** at the root of the repository:
   ```yaml
   container_name: payments-api
   container_type: backend          # optional: frontend | backend | empty_repo (default: empty_repo)
   domain: payments-api             # optional: prefix or domain; '-uat' is added automatically (defaults to <container_name>-uat.wormlabs.in)
   ```
3. Open a Pull Request into `master`. PR checks validate `service.yaml` and run unit tests.
4. Merge the PR into `master`. The **Provision Service** workflow runs automatically and:
   - Creates `OpenOrbitNova/<container_name>` with `master` as the default branch (initialized with `.github/workflows/` and `.gitignore`), branches `Release` from `master`, `Development` from `Release`, and `feature/initial-deployment` from `Development` containing the template code.
   - Applies branch protection rulesets to `Development`/`Development-*`, `Release`/`Release-*`, and `master`.
   - Creates the `<container_name>` Docker Image app inside your **`UAT`** Coolify project (`ghcr.io/openorbitnova/<container_name>:uat`, port `80`, `/health` enabled, `https://<prefix>-uat.wormlabs.in`).
   - Sets `COOLIFY_UAT_WEBHOOK_URL` and `COOLIFY_API_TOKEN` secrets in the new repository.

## Required GitHub Secrets & Variables (on this repo)

- **Secrets** (`Settings → Secrets and variables → Actions → Secrets`):
  - `ORG_GH_TOKEN`: Classic GitHub PAT with `repo`, `workflow`, and `admin:org` scopes.
  - `COOLIFY_ADMIN_TOKEN`: Coolify API token with **`read` + `write` + `deploy`** permissions.
  - `COOLIFY_DEPLOY_TOKEN`: Coolify API token with **`read` + `deploy`** permissions (stored as `COOLIFY_API_TOKEN` on each created repo).
  - `COOLIFY_BASE_URL`: Your Coolify dashboard base URL (e.g. `https://coolify.wormlabs.in`).
- **Optional Variables** (`Variables` tab):
  - `BASE_DOMAIN`: Defaults to `wormlabs.in`.
  - `COOLIFY_UAT_PROJECT_NAME`: Defaults to `UAT`.
