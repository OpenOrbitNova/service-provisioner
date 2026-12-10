# Service Provisioner

Automates creating new repositories under `OpenOrbitNova`, scaffolding code and CI/CD pipelines, protecting `Development` / `Release` / `master`, provisioning a Coolify project + UAT Docker app on port `80`, and wiring `COOLIFY_UAT_WEBHOOK_URL` + `COOLIFY_API_TOKEN` secrets automatically when a PR is merged to `master`.

## Usage

1. Create a branch from `master` (never commit directly to `master`).
2. Add a file `services/<container_name>.yaml`:
   ```yaml
   container_name: payments-api
   container_type: backend          # optional: frontend | backend | empty_repo (default: empty_repo)
   domain: payments-api-uat         # optional: prefix or full domain (defaults to <container_name>-uat.wormlabs.in)
   ```
3. Open a Pull Request into `master`. PR checks validate the YAML config and run unit tests.
4. Merge the PR into `master`. The **Provision Service** workflow runs automatically and:
   - Creates `OpenOrbitNova/<container_name>` with empty `Development`, `Release`, and `master` branches plus `feature/initial-deployment` containing the template code and CI/CD workflows.
   - Applies branch protection rulesets to `Development`/`Development-*`, `Release`/`Release-*`, and `master`.
   - Creates a Coolify project named `<container_name>`, a `uat` environment, and a Docker Image app (`ghcr.io/openorbitnova/<container_name>:uat`) on port `80` with `/health` enabled and the resolved `wormlabs.in` domain.
   - Sets `COOLIFY_UAT_WEBHOOK_URL` and `COOLIFY_API_TOKEN` secrets in the new repository.

## Required GitHub Secrets & Variables (on this repo)

- **Secrets** (`Settings → Secrets and variables → Actions → Secrets`):
  - `ORG_GH_TOKEN`: GitHub PAT with `repo`, `workflow`, and org/repo admin permissions to create repos, rulesets, and Actions secrets.
  - `COOLIFY_ADMIN_TOKEN`: Coolify API token with **`read` + `write` + `deploy`** permissions.
  - `COOLIFY_DEPLOY_TOKEN`: Coolify API token with **`read` + `deploy`** permissions (stored as `COOLIFY_API_TOKEN` on each created repo).
  - `COOLIFY_BASE_URL`: Your Coolify dashboard base URL (e.g. `https://coolify.wormlabs.in`).
- **Optional Variable** (`Variables` tab):
  - `BASE_DOMAIN`: Defaults to `wormlabs.in`.
