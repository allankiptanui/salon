# Local Supabase Acceptance Environment (Windows)

**Purpose:** run database acceptance checks for Lilland against a disposable local Supabase stack. This procedure does not apply migrations or write data to the hosted `lilland-salon` project.

## Safety rules

- Use branch `security/platform-capability-remediation` at reviewed commit `367805db4f0edd67ce248fa7533071dc7cdcc565`.
- Never run `supabase db push`, `supabase migration up --remote`, `supabase db reset --remote`, or any command with a hosted database URL as its target.
- Do not run `supabase db reset` against the repository's historical migration directory. The repository has historical migration reconciliation gaps; replaying the historical chain is not an approved baseline strategy.
- The only permitted hosted operation in this procedure is a schema-only dump. It must not include application data. The dump is restored into the local disposable database.
- Do not copy production rows, auth users, secrets, storage objects, or personal information into the local environment.
- Keep `MPESA_ENABLED=false`. Do not deploy.

## 1. Prerequisites

Install and start Docker Desktop (with the WSL 2 backend enabled), Git, and Node.js 20+. Open PowerShell. Confirm Docker is healthy:

```powershell
docker version
docker info
node --version
git --version
```

Install the Supabase CLI using the official Windows instructions, or use the project-scoped CLI once installed. Confirm:

```powershell
supabase --version
```

Supabase local development requires a Docker-compatible runtime. The local stack is self-contained and does not consume hosted project database writes.

## 2. Create a clean, isolated workspace

Use a new folder outside any existing Lilland checkout:

```powershell
$ErrorActionPreference = 'Stop'
$Root = Join-Path $HOME 'lilland-local-acceptance'
New-Item -ItemType Directory -Force -Path $Root | Out-Null
Set-Location $Root

git clone https://github.com/allankiptanui/salon.git repo
Set-Location (Join-Path $Root 'repo')
git fetch origin security/platform-capability-remediation
git checkout --detach 367805db4f0edd67ce248fa7533071dc7cdcc565

$Actual = (git rev-parse HEAD).Trim()
if ($Actual -ne '367805db4f0edd67ce248fa7533071dc7cdcc565') {
  throw "Wrong source revision: $Actual"
}
git status --short
```

The working tree should be clean. Do not switch to `main`.

## 3. Create a separate local Supabase project directory

Do not initialize Supabase in the repository root. Keep the local stack configuration separate so the repository's historical migration chain cannot be auto-replayed.

```powershell
Set-Location $Root
New-Item -ItemType Directory -Force -Path 'local-stack' | Out-Null
Set-Location (Join-Path $Root 'local-stack')
supabase init
```

Use the generated local `supabase/config.toml` (or `config.jsonc`) and assign a unique local project id such as `lilland-local-acceptance`. Do not add a `[db.seed]` entry pointing to the repository seed or migration files. Start only this local stack:

```powershell
supabase start
supabase status
```

Record the local DB connection string printed by `supabase status`. It should use localhost (normally port 54322). If the host is not localhost/127.0.0.1, stop and investigate before continuing.

## 4. Obtain a schema-only baseline (hosted read-only operation)

This step requires authorized Supabase CLI access to the existing project. It exports schema definitions only; it does not export application rows. Do not run any command that pushes, repairs, resets, or migrates the hosted project.

```powershell
$ProjectRef = 'tqcrorcnawcdlvscztfr'
supabase db dump --remote=$ProjectRef --file (Join-Path $Root 'hosted-schema-only.sql')
if ($LASTEXITCODE -ne 0) { throw 'Schema-only dump failed.' }

$Dump = Join-Path $Root 'hosted-schema-only.sql'
if (-not (Test-Path $Dump)) { throw 'Schema dump was not created.' }
```

The CLI dump defaults to schema-only (no application data and no custom roles). It also excludes Supabase-managed schemas such as auth and storage, plus schemas created by extensions. Therefore this is an application-schema baseline, not a complete or byte-for-byte clone of the hosted Supabase project. The local stack supplies its own managed schemas and standard roles. Before trusting authorization results, reconcile custom roles, extensions, grants, and default privileges. Supabase CLI v3 prints a Target line naming the selected database; confirm it names the expected hosted project for this read-only export. If the target is unclear or wrong, stop. Treat the dump as confidential because database definitions can reveal internal implementation details. Do not commit it or upload it to the repository.

**Target verification:** inspect the command output and confirm the selected target is the expected hosted project for this read-only dump. If the CLI reports a different target, stop. This is the only command in this procedure that should contact the hosted database.

## 5. Restore the baseline into the local database only

Use the local connection details from `supabase status`. The standard local Postgres container can be located with:

```powershell
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Identify the container for the local project id `lilland-local-acceptance` (typically `supabase_db_lilland-local-acceptance`). Verify its name before running the restore:

```powershell
$DbContainer = 'supabase_db_lilland-local-acceptance'
$Running = docker ps --format '{{.Names}}'
if ($Running -notcontains $DbContainer) {
  throw "Expected local DB container '$DbContainer' is not running. Do not guess a container name."
}
```

Restore the schema dump into the local Postgres container. The command below explicitly connects to the container's local database. Because a fresh local stack may have broader default privileges than the source schema dump, review the Supabase dump guidance and the dump's GRANT/REVOKE statements first. If you need to revoke target default privileges to preserve source ACL expectations, run the appropriate ALTER DEFAULT PRIVILEGES statements against this local container only, never against the hosted project. Do not blindly apply broad privilege changes without checking the source grants.

```powershell
Get-Content -Raw $Dump | docker exec -i $DbContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
if ($LASTEXITCODE -ne 0) { throw 'Local schema restore failed.' }
```

If the dump reports missing extensions, roles, or dependencies, stop and reconcile the local baseline; do not work around errors by applying historical migrations or by changing the hosted project. Because auth/storage are excluded, confirm the required app schemas and functions resolve against the local stack's own auth/storage objects before proceeding.

## 6. Apply only the nine reviewed forward migrations locally

The migration files are in `repo/supabase/migrations`. Do not use `supabase db reset` or `supabase db push` for this step. Apply only the reviewed nine files in timestamp order, directly to the verified local container.

```powershell
$Repo = Join-Path $Root 'repo'
$MigrationDir = Join-Path $Repo 'supabase/migrations'
$MigrationNames = @(
  '20261223100000_platform_capability_grants_foundation_v1.sql',
  '20261223101000_platform_security_audit_foundation_v1.sql',
  '20261223102000_platform_capability_authorization_v1.sql',
  '20261223103000_marketplace_moderation_capability_v1.sql',
  '20261223104000_marketplace_moderation_rls_capability_v1.sql',
  '20261223105000_subscription_catalogue_editor_capability_v1.sql',
  '20261223106000_platform_global_suspension_v1.sql',
  '20261223107000_marketplace_global_suspension_booking_guard_v1.sql',
  '20261223108000_marketplace_global_suspension_provider_guard_v1.sql'
)

foreach ($Name in $MigrationNames) {
  $Path = Join-Path $MigrationDir $Name
  if (-not (Test-Path $Path)) { throw "Missing reviewed migration: $Name" }
  Write-Host "Applying locally: $Name"
  Get-Content -Raw $Path | docker exec -i $DbContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -ne 0) { throw "Local migration failed: $Name" }
}
```

This applies the migrations to the disposable local database only. It does not update the Supabase migration ledger on the hosted project.

## 7. Seed synthetic acceptance actors

The schema-only dump contains no application rows. Some acceptance tests require a platform-owner principal and at least one active non-owner profile; others require test users, memberships, branches, providers, bookings, or portfolio records.

Do not copy production user rows. Before executing data-dependent SQL acceptance tests, prepare deterministic synthetic fixtures in the local database only:
- synthetic Auth users with known test-only UUIDs and confirmed test email addresses;
- matching `public.profiles` rows and required platform-owner principal setup;
- only the minimum related membership/provider/booking records required by each test;
- test-only passwords and credentials, never reused from real accounts.

First inspect each SQL acceptance file's fixture assumptions and dependencies. Do not run a test that selects an arbitrary existing owner/customer/provider and assume it will pass against an empty schema. If a test lacks a deterministic fixture setup/cleanup, write that fixture as a separate rollback-only local test harness before running it. Record the exact test command and output.

## 8. Acceptance test order

Run in this order, stopping on the first failure:

1. Baseline compatibility: confirm every referenced relation, column, trigger, policy, role, and function exists in the restored schema.
2. Apply the nine migrations locally (Step 6).
3. Run SQL acceptance files for capability grant/revoke, audit atomicity, Marketplace moderation/RLS, subscription catalogue authorization, global suspension, and customer/provider booking guards.
4. Run authenticated API/browser tests with local Supabase URL and local anon key only.
5. Run the existing CI-equivalent checks:

```powershell
Set-Location (Join-Path $Root 'repo')
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

For Playwright authenticated tests, use dedicated local test accounts and explicitly configure the test runner to target the local URL. Do not use production credentials or the hosted anon/service-role keys.

## 9. Evidence and cleanup

Capture:
- reviewed source commit SHA;
- Docker, Supabase CLI, Node versions;
- local Supabase status and localhost DB target;
- schema dump timestamp (do not publish the dump itself);
- each migration name and success/failure;
- SQL acceptance test names and full output;
- authenticated browser test names and full output;
- any skipped test and its reason.

When finished, stop the local stack:

```powershell
Set-Location (Join-Path $Root 'local-stack')
supabase stop
```

Do not delete the workspace until test logs and evidence have been reviewed. Do not commit the schema dump, local credentials, or synthetic user secrets.

## Release boundary

Passing these local tests is necessary but not sufficient for release. Applying migrations to the existing hosted project, enabling M-Pesa, merging branches, enabling production deployments, or deploying either application each requires separate explicit approval.
