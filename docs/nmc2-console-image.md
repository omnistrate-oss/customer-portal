# NMC² console image

This branch (`nmc2-console-layout`) builds the customer portal with the console layout and the NMC² brand as a container image. NMC² is NorthMark Compute & Cloud, part of NorthMark Strategies. The image is meant to be set as the custom image of an Omnistrate customer portal. The master image (`ghcr.io/omnistrate-oss/customer-portal`) and the Nebius variant (`docs/nebius-console-image.md`) are built by their own workflows and do not change.

## What the image shows

- The console shell behind `PORTAL_CONSOLE_LAYOUT=nmc2`: a black sidebar with the white NMC² mark, a region selector, a region home, a global overview map, Billing and Administration.
- The NMC² design language from nmc2.com: black and white surfaces, electric blue `#2b9cfc` for active states and focus, deep blue `#0066cc` for filled buttons, gold `#ddb67c` as a sparing accent, Roboto, and square corners. The tokens live in `app/globals.css` (`--console-*`) and `src/themeConfig.ts` (`consoleColors`, `consoleShape`, `nmc2BrandColors`). The brand name, lines and logo paths live in `src/constants/consoleBrand.ts`, and the logos in `public/nmc2/`.
- NMC² sign-in, sign-up and password pages (`app/(public)/components/Nmc2AuthLayout.tsx`).
- Offerings whose cloud provider is AWS, with their regions from `awsRegions`. The region metadata is in `app/(dashboard)/console/utils.ts`, and the map locations are in `app/(dashboard)/console/components/map/regionLocations.ts`.
- Three services, registered in `app/(dashboard)/console/registry/services.ts`:

| Service          | Console slug     | Offering match           | Tabs                                                     |
| ---------------- | ---------------- | ------------------------ | -------------------------------------------------------- |
| Object Storage   | `object-storage` | service name `/rustfs/i` | Overview, Buckets, Connect, Console, Monitoring, Logs, Settings|
| Batch Scheduling | `batch`          | service name `/armada/i` | Overview, Queues, Jobs, Connect, Lookout, Monitoring, Logs, Settings|
| Slurm Clusters   | `slurm`          | service name `/soperator\|slurm/i` | Overview, Nodes, Jobs, Connect, Monitoring, Logs, Settings|

## Service filter

While the console layout is active, the portal shows only the NMC² services, even when the provider org offers others, such as the Demo Org's Postgres and Supabase offerings. The filter runs on the server, so hidden services never reach the browser:

- `src/constants/consoleServiceMatch.ts` holds the service name patterns (`/rustfs/i`, `/armada/i`, `/soperator|slurm/i`). The console registry matches offerings with the same patterns, so the filter and the registry cannot drift apart.
- `src/server/api/consoleVisibility.ts` reads the signed-in user's offerings and subscriptions with the user's own token, caches them for a minute per token, and collects the IDs of every other service with its plans, resources, URL keys and subscriptions.
- `src/server/utils/consoleServiceFilter.ts` applies them in the API proxy (`pages/api/action.js`). A request whose path or query names a hidden service, plan or subscription returns 404 without reaching the backend. A response that is itself a hidden record, such as a hidden instance, returns 404. Every list in every other response loses its hidden records, by service ID, plan ID, subscription ID, resource ID or service name. This covers the offerings and subscriptions that every page loads, and the instance, snapshot, audit event, notification, cloud account and billing lists built on them.
- The portal's own routes apply the same rules: `/api/console-billing-usage` reads only NMC² subscriptions, and the workflow runs, metrics, metrics events and snapshots routes answer 404 for an instance of a hidden service.
- If the backend cannot be read, the visibility sets are empty and records are still filtered by their service name.

Direct URLs to a hidden instance render the console's "not found" state. The default portal routes show "Product Not Found", because the hidden offering and subscription are missing from their data. The unit test is `scripts/console-service-filter.test.mjs` (`yarn test:console-service-filter`).

## Monitoring and Logs

The Monitoring tab renders the service's dashboard from `src/constants/consoleMetrics/dashboards/` when the plan enables customer metrics. The portal server resolves the dashboard's query IDs to PromQL in `pages/api/console-metrics.ts` and runs them against the instance's Grafana datasource `prom-<instance ID>`, with the Grafana login from the instance's metrics configuration; the browser never sees an expression or a credential. Every expression filters on `namespace="$namespace"`.

- Object Storage: capacity used against usable, objects and buckets, size and objects by bucket, S3 requests by operation and by outcome, latency percentiles, ingress and egress, and container CPU, memory and volumes.
- Batch Scheduling: scheduler leader and cycle time, queued jobs per queue, jobs scheduled, job state changes, job pods by phase, job run duration, and container CPU, memory and volumes. The executor's cluster capacity is left out, because on the shared plan it counts the whole shared cell.
- Slurm Clusters: nodes by state, CPU and memory allocation per node, jobs by state and per partition, main and backfill scheduler cycle times, and container CPU, memory and volumes.

When the instance has no readable `prom-<instance ID>` datasource, as on the dedicated plan's cell today, the tab says that metrics are not available for the instance yet.

The Logs tab streams pod logs when the plan enables logs and Omnistrate reports the instance's pods.

## Tab contract

The service tabs run Omnistrate custom workflows on the instance and render the JSON that each workflow returns. `docs/nmc2-tab-contract.md` defines the endpoints, parameters, verbs and result documents. The verbs are listed in upper case in `src/constants/consoleWorkflows.ts`; the portal server returns workflow runs only for the verbs in that list. A tab whose verb is missing from the instance's supported operations shows that it is not available for this plan version.

## Image

| Field     | Value                                                                                    |
| --------- | ---------------------------------------------------------------------------------------- |
| Image     | `ghcr.io/omnistrate-oss/customer-portal-nmc2-console`                                    |
| Tags      | `<full commit SHA>` for every build, and `nmc2-console-latest` for the newest build      |
| Platforms | `linux/amd64` and `linux/arm64`                                                          |
| Workflow  | `.github/workflows/package-nmc2-console.yml`, which runs on every push to this branch    |
| Port      | 8080                                                                                     |
| User      | `node`, UID 1000 and GID 1000                                                            |

The branch has not been pushed, so the workflow has not run and the package does not exist yet. A push that changes only files under `docs/` builds no image.

To build the image locally instead:

```bash
docker build --build-arg APP_VERSION=nmc2-console-$(git rev-parse HEAD) -t customer-portal-nmc2-console:local .
```

The Dockerfile defaults `PORTAL_CONSOLE_LAYOUT_DEFAULT` to `nmc2`, so the build needs no layout argument.

## Runtime configuration

One image serves any environment. No value is fixed at build time except `PORTAL_CONSOLE_LAYOUT`, which defaults to `nmc2` in this image and can still be overridden at run time.

| Variable                          | Read by                 | Required | Default in the image           | Set by an Omnistrate hosted portal                                                   |
| --------------------------------- | ----------------------- | -------- | ------------------------------ | ------------------------------------------------------------------------------------ |
| `PROVIDER_EMAIL`                  | Server                  | Yes      | None                           | Yes. It is `apikey@apikeys.invalid` when the portal signs in with an org API key.    |
| `PROVIDER_PASSWORD`               | Server                  | Yes      | None                           | Yes. It is the org API key set as the portal's API key, or a key Omnistrate creates. |
| `YOUR_SAAS_DOMAIN_URL`            | Server                  | Yes      | None                           | Yes, from the portal endpoint.                                                       |
| `ENVIRONMENT_TYPE`                | Server and proxy        | No       | `PROD` when unset              | Yes, from the portal's environment type.                                             |
| `PORTAL_CONSOLE_LAYOUT`           | Server, at request time | No       | `nmc2`                         | No. Omnistrate passes no custom variables, so the image default applies.             |
| `NEXT_PUBLIC_BACKEND_BASE_DOMAIN` | Server, at run time     | No       | `https://api.omnistrate.cloud` | No.                                                                                  |
| `MAIL_USER_EMAIL`                 | Server                  | Yes      | None                           | Yes, from the Sender Email Configuration or Omnistrate's mailer.                     |
| `MAIL_USER_PASSWORD`              | Server                  | Yes      | None                           | Yes, from the same source.                                                           |
| `MAIL_SMTP_HOST`                  | Server                  | No       | `smtp.gmail.com`               | Yes.                                                                                 |
| `MAIL_SMTP_PORT`                  | Server                  | No       | `587`                          | Yes.                                                                                 |
| `MAIL_FROM`                       | Server                  | No       | `MAIL_USER_EMAIL`              | Yes.                                                                                 |
| `NODE_INDEX`                      | Server                  | No       | None                           | Yes, per replica. The mail job runs only where it is unset or `0`.                   |
| `APP_VERSION`                     | Server                  | No       | `nmc2-console-<commit SHA>`    | No. The workflow sets it as a build argument.                                        |

The other variables (`YOUR_SAAS_DOMAIN_ALIAS`, `POD_IP`, `GOOGLE_ANALYTICS_TAG_ID`, the reCAPTCHA keys, `DISABLE_PASSWORD_LOGIN`, `AWS_ACCOUNT_ID`, `GCP_PROJECT_ID`, `GCP_PROJECT_NUMBER`) behave as `docs/nebius-console-image.md` describes.

### PORTAL_CONSOLE_LAYOUT

`PORTAL_CONSOLE_LAYOUT=nmc2` selects the console shell. `nebius` is accepted as an alias for the same shell, so a deployment that still sets it keeps the console. Any other value, such as `default`, keeps the default portal layout. The server reads the variable on every request (`src/server/utils/getConsoleLayout.ts`), so `-e PORTAL_CONSOLE_LAYOUT=default` switches a running container back to the default layout. The sign-in pages carry the NMC² frame in either layout.

## Run locally

### From source

```bash
YARN_ENABLE_SCRIPTS=false yarn install
yarn build
```

`server.js` listens on port 8080 in production. Create an env file outside the repository, or a `.env.local` in it, which `.gitignore` excludes:

```bash
PROVIDER_EMAIL=apikey@apikeys.invalid
PROVIDER_PASSWORD=<org API key>
ENVIRONMENT_TYPE=DEV
NEXT_PUBLIC_BACKEND_BASE_DOMAIN=https://api.omnistrate.cloud
YOUR_SAAS_DOMAIN_URL=http://localhost:8080
PORTAL_CONSOLE_LAYOUT=nmc2
MAIL_USER_EMAIL=<any address>
MAIL_USER_PASSWORD=<any value>
NODE_INDEX=1
```

Then run `NODE_ENV=production node server.js` with those variables and open `http://localhost:8080`. Dummy mail values are enough: the server reports that the mail credentials fail verification and still serves the portal, and `NODE_INDEX=1` keeps the mail job off.

### From the image

```bash
docker run --rm --env-file <env file> -p 3014:8080 ghcr.io/omnistrate-oss/customer-portal-nmc2-console:<commit SHA>
```

Set `YOUR_SAAS_DOMAIN_URL=http://localhost:3014` in the env file for this mapping.

### Signing in

The console pages need a customer user of the provider org that owns the NMC² services, with a subscription to at least one of the three plans. Without one, the portal stops at the sign-in page.

## How Omnistrate runs a custom portal image

The rules in `docs/nebius-console-image.md` apply unchanged: one portal per environment type, images from `ghcr.io` only and public, port 8080 with a TCP health check, UID and GID 1000, a custom image only together with a custom Sender Email Configuration, no custom variables, and `name:tag` references without digests.

## Set the image on a portal

These steps change a live portal. Only the portal owner should run them.

1. Push the branch so that the workflow builds the image, and confirm that `docker pull` of the package `customer-portal-nmc2-console` works without credentials. If the package shows as private, open its package settings on GitHub, choose Change visibility and then Public.
2. Choose the commit SHA tag to deploy from the workflow summary.
3. Open https://omnistrate.cloud/saas-portal (Tenant Management, then Customer Portal) and edit the row for the environment type of the NMC² services.
4. Set Configuration Profile to Custom Customer Portal.
5. Under Image Configuration, set Image Name/Tag to `omnistrate-oss/customer-portal-nmc2-console:<commit SHA>`. Wait until the form reports that the image is accessible.
6. Under Sender Email Configuration, enter the SMTP username, password, host, port and From address.
7. Choose Save, and wait until the portal status returns to Running.
8. Open the portal URL, sign in as a customer user, and check the three services and the Billing page.

To roll back, edit the same row and set Configuration Profile back to Default, or set the previous commit SHA tag.

The same change through the API is `PATCH https://api.omnistrate.cloud/2022-09-01-00/saas-portal/<environment type>` with `imageConfig` set to `{"imageRegistry": "ghcr.io", "imageName": "omnistrate-oss/customer-portal-nmc2-console", "imageTag": "<commit SHA>"}` and `emailConfig` set to the SMTP settings.

## Security

- The image holds no secret. The build context excludes every `.env` file, the build arguments are `APP_VERSION` and `PORTAL_CONSOLE_LAYOUT_DEFAULT` only, and credentials reach the container as run-time variables.
- The container runs as the non-root user `node` (UID 1000).
- The Connect tabs never show a password. The snippets use placeholders such as `<root password>` and `<admin password>`, and the plans do not export the passwords.
- The API proxy at `/api/action` keeps stripping credential parameters from instance and snapshot responses.
