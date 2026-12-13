# NamaPlatform self-hosted commercial installation

The EforU profile is for a controlled commercial demonstration on a dedicated Ubuntu Server 24.04 LTS VPS. The E1 authorization limits still apply to operational use. See [the E1 release report](../../docs/NAMA_EFORU_E1_RELEASE_CANDIDATE.md#authorization-and-readiness) and [the commercial runbook](../../docs/NAMA_COMMERCIAL_DEPLOYMENT_RUNBOOK.md). The [Persian installation guide](INSTALL.fa.md) gives the owner the same procedure.

## Runtime and sizing

| Component | Pinned version | Use |
| --- | --- | --- |
| PostgreSQL | 17.12, pinned by SHA-256 manifest | Auth and commercial data, named Docker volume |
| GoTrue | 2.184.0 | Email/password, sessions, provider administration |
| PostgREST | 13.0.4 | Commercial RPC and public schema |
| Deno | 2.9.6 | Existing commercial account handler and locked dependencies |
| Caddy | 2.10.2 Alpine | HTTP redirect, HTTPS, static frontend and API gateway |
| Node | 24.11.1 Bookworm Slim | Build and compile policy on demand |

Use 2 vCPUs, 4 GB RAM and at least 20 GB SSD, with 10 GB free before installation. Plan more disk for dataset growth, retained builds, Docker image layers and backups. Nominal container memory caps total 2,144 MiB. PostgreSQL uses 256 MB shared buffers, 4 MB work memory per query operation, 64 MB maintenance work memory and 35 connections. PostgREST and GoTrue pool eight and six connections respectively. The 1 GB effective cache setting is a query planner estimate. These are configuration values. Actual usage depends on connections, dataset size and activity. Run `namactl monitor` under staging load to record memory, CPU, block I/O, disk space, database size and restarts. Stop other nonessential workloads during the one-time build if the VPS is short on memory. Log rotation is three files of 10 MB per service.

In a local idle fixture, process RSS was 35 MiB for the PostgreSQL parent, 28 MiB for GoTrue, 56 MiB for Deno and 44 MiB for Caddy. The PostgreSQL database was 11 MB with synthetic records. The workspace Docker counters did not yield reliable per-container memory or CPU readings. Measure PostgREST and total service memory, cache and CPU on the VPS during E2B.

Caddy publishes TCP 80/443 in public mode. The database, Auth, REST and account ports stay on the private Docker network. Caddy and Auth also have outbound access for ACME and optional SMTP. The browser uses a single HTTPS origin. Caddy serves the commercial artifact and routes `/auth/v1/*`, `/rest/v1/*` and `/functions/v1/nama-commercial-accounts`. The latter calls Auth and REST through Caddy's private listener. The service-role key and database credentials stay server-side. The frontend receives only the HTTPS URL and anonymous publishable JWT. PostgreSQL uses core UUID support and GoTrue's own migrations. The bootstrap provisions `supabase_auth_admin`, the PostgREST login and the no-login `anon`, `authenticated` and `service_role` roles. JWT role mapping, membership, deactivation and session enforcement use the existing commercial contracts.

Each installation gets a unique Compose project and separate volumes. Use a dedicated IP for each public gateway or plan one shared edge proxy with separately routed private listener ports. Two installations cannot bind the same host IP/port pair. Local mode uses distinct loopback ports and Caddy's private CA. Studio, Realtime, Storage, Analytics, image transformation, Supavisor and Kong have no runtime role in this installation.

## Initial installation

On Ubuntu, install Git, Python 3, CA certificates, curl and util-linux with `sudo apt update && sudo apt install -y git python3 ca-certificates curl util-linux`. Install [Docker Engine and Compose](https://docs.docker.com/engine/install/ubuntu/) using Docker's Ubuntu instructions. Use Compose v2.30 or later for raw environment files and Docker BuildKit for the account image. Give the designated operator Docker access and protect that access like root. Set the DNS A record and allow inbound 80/443 before public startup. Leave port 5432 and the application service ports closed. If publishing an AAAA record, validate a separate IPv6 edge listener and routing. This Compose package publishes an IPv4 listener.

```bash
git clone --branch release/eforu-1.0.1 https://github.com/mo90mosleh/NamaPlatform.git
cd NamaPlatform
git switch --detach VERIFIED_RELEASE_SHA

export NAMA_INSTANCE_DIR="$HOME/nama-instances/eforu"
install -d -m 700 "$NAMA_INSTANCE_DIR"
install -m 600 deployment/self-hosted/.env.example "$NAMA_INSTANCE_DIR/.env"
install -m 600 deployment/self-hosted/profiles/eforu.json "$NAMA_INSTANCE_DIR/profile.json"
python3 -c 'import uuid; print(uuid.uuid4())'
editor "$NAMA_INSTANCE_DIR/.env"

deployment/self-hosted/namactl generate-secrets
deployment/self-hosted/namactl preflight
deployment/self-hosted/namactl build
deployment/self-hosted/namactl start
deployment/self-hosted/namactl health
deployment/self-hosted/namactl create-admin
deployment/self-hosted/namactl monitor
```

Use the published E2A commit for `VERIFIED_RELEASE_SHA` and restrict access to the private repository as applicable. Run the operator commands from the same Git checkout and set `NAMA_INSTANCE_DIR` in each shell. Enter the administrator email and initial password interactively and deliver them through an approved private channel. Have the administrator change the initial password. If creating the Auth user succeeds but membership creation fails, inspect the Auth account and the deployment identity before retrying. Changing the password does not require SMTP.

| Owner input | Settings |
| --- | --- |
| Installation identity | Unique `NAMA_PROJECT`, `NAMA_DEPLOYMENT_ID`, a generated `NAMA_ORG_ID`, and the approved `NAMA_ORG_NAME`. Give the dedicated database a name with `NAMA_DB_NAME`. Preserve the identifiers after initialization. |
| Network | `NAMA_DOMAIN`, exact HTTPS `NAMA_ORIGIN` without trailing slash, and `NAMA_BIND_IP`. Public defaults are ports 80/443. |
| License and capabilities | Use the approved `profile.json`. The EforU profile enables Organization Chart, KPI, administrator account management, Namayar, Namasaz and tours. Process and OKR remain disabled. The bootstrap creates only the organization and deployment records. |
| Optional feedback | Set `NAMA_FEEDBACK=true` only for an approved demonstration feedback workflow. |
| Session settings | `NAMA_AUTH_JWT_TTL` sets the access-token lifetime in seconds. Use 300–3600 with 3600 as the default. |
| Optional recovery | Set SMTP host, port, user and sender when verified. Run `namactl smtp-password` to store the password privately. Keep `NAMA_RECOVERY=false` until the SMTP tests and approval described below. Public registration stays disabled. |
| Optional Power BI | Keep `NAMA_POWER_BI=false` until an approved report, viewer ACL and commercial report metadata have been configured. Approval requires testing both permitted and denied viewer access. |
| Backup | Set `NAMA_BACKUP_KEEP` and choose an approved encrypted off-host copy destination. The built-in retention applies to local backup sets only. |

Use `NAMA_BUILD_CA_FILE` only when the build environment needs a different trusted CA bundle. The default is Ubuntu's system bundle. The npm build mounts it read-only and the Deno build uses a BuildKit secret mount. Dependency downloads still verify TLS.

For a **local** test, set `NAMA_MODE=local`, `NAMA_DOMAIN=localhost`, `NAMA_BIND_IP=127.0.0.1`, distinct unprivileged ports such as `38181` and `38443`, and `NAMA_ORIGIN=https://localhost:38443` before generating secrets. Use the CA exported to `.state/local-root.crt` after startup for the isolated browser or curl. Keep the local CA out of your production trust store.

## Operations

```bash
deployment/self-hosted/namactl health
deployment/self-hosted/namactl stop
deployment/self-hosted/namactl start
deployment/self-hosted/namactl restart
deployment/self-hosted/namactl backup
deployment/self-hosted/namactl verify-backup /absolute/path/to/backup-set
deployment/self-hosted/namactl schedule
```

The scheduler prints the systemd user timer enablement command. Enable user lingering for the designated operator if backups must run after logout. Check the first timer event and alerts in the journal. Keep the operating checkout and instance path stable while the timer is installed.

Database initialization registers the exact installation identity in a private schema. Existing databases with a different or missing identity are refused. The ordered migration manifest covers the base, portal and commercial 01–08 scripts. An advisory lock serializes changes. The ledger records SHA-256 for each SQL input. Edits, reorderings or gaps fail verification. Future schema changes must append new scripts to the manifest. The same volume can be stopped and restarted without rerunning successful migrations. When changing a licensed setting, rerun `namactl start` to recreate affected services, then `namactl apply-profile`. When the public connection or feedback setting changes, use the upgrade workflow to activate the matching artifact. Update the profile revision when changing the licensed policy, and review the compiler output on staging.

A backup contains Auth, membership, schema, commercial records and the application migration ledger. Each set includes a compressed PostgreSQL custom archive, deployment scope and SHA-256 checksums. Verification also decodes the archive. Back up the instance `.env`, `profile.json` and `.state/secrets.json` separately in encrypted restricted storage. Protect Caddy's certificate volume if retaining its certificates and keys. These materials can grant access. Keep the signing secret to preserve existing sessions during an approved disaster recovery. Using fresh signing keys invalidates existing tokens and requires sign-in again. Treat the archive as sensitive even if you rotate every secret.

### Isolated restore

1. Create a separate private instance directory. Copy the source settings/profile, then choose a distinct `NAMA_PROJECT`, loopback ports and a local HTTPS origin. Keep the backed-up deployment and organization identifiers.
2. Set `NAMA_INSTANCE_DIR` to that directory, run `namactl generate-secrets`, then `namactl restore /absolute/path/to/backup-set`. Restore accepts an empty guarded database and refuses an active application stack or a different backup scope. Do this before `init` or `start`.
3. Run `namactl build`, `start` and `health`. Check Auth sign-in, membership, policy, KPI definitions, values and history before considering any production recovery. Use private data handling for any real archive.

### Upgrade and application rollback

Record the current artifact ID with `readlink "$NAMA_INSTANCE_DIR/site/current"`. Keep its static directory and account image. Check out the approved new release SHA in the same operating checkout, then run `deployment/self-hosted/namactl upgrade`. This creates and verifies a pre-upgrade backup, builds the new artifacts, stops gateway traffic, applies pending migrations, switches the static artifact and checks service health. Apply the profile explicitly when entitlements change.

Run `deployment/self-hosted/namactl rollback PREVIOUS_ARTIFACT_ID` for an application rollback when the previous image and frontend are present and compatible with the current database schema. Database migrations remain applied. For incompatible schema changes, restore the pre-upgrade backup in an isolated project, validate it, and obtain approval for a separate database cutover. Ordinary start, stop, upgrade and rollback preserve the named volumes.

## Reproduce isolated acceptance

Run the smoke test from the checked-out release on an isolated Docker host.

```bash
python3 deployment/self-hosted/tests/validate-local.py /tmp
```

The smoke test chooses fresh Compose projects and loopback ports. It checks the deployed static artifact and Auth/REST routes through Caddy TLS, tests password change and token revocation, then records synthetic KPI targets and actuals. It checks restart persistence and an unchanged migration ledger. A separately bootstrapped project restores the verified backup and compares sign-in and the KPI snapshot. The test stops successful fixtures and leaves the private work directory and volumes available for inspection. Use the existing [commercial regression commands](../../docs/NAMA_COMMERCIAL_DEPLOYMENT_RUNBOOK.md) for broader browser and provider coverage.

## E2B hosted acceptance

1. Confirm domain, DNS, administrator, maintenance window, firewall rules and encrypted backup destination. Provision only with deployment authorization.
2. Install the pinned E2A commit in staging. Validate public HTTPS and redirects externally, private ports and unauthenticated API behavior. Capture actual resource use and restart counts with low concurrent use.
3. Enroll the initial administrator and exercise sign-in, password change, synthetic viewer activation/deactivation and revocation. Verify anonymous denial, licensed module navigation, and KPI write/read across sessions.
4. Schedule a backup and restore its result into a separate isolated project. Validate Auth and KPI data and record restore time.
5. Keep recovery and reports disabled unless SMTP delivery/reset/session behavior and tenant-specific Power BI authorization pass acceptance. Verify authorized feedback if enabled.
6. Obtain approval for a controlled demonstration before using customer records. Apply E1's operational authorization limits when deciding who gets access.
