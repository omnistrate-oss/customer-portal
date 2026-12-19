# Nebius console image

This document describes the Nebius variant of the console image, built from the `nebius-console-layout` branch. The `nmc2-console-layout` branch builds the NMC² variant, which `docs/nmc2-console-image.md` describes.

This branch (`nebius-console-layout`) builds the customer portal with the Nebius console layout as a container image. The image is meant to be set as the custom image of an Omnistrate customer portal. The master image (`ghcr.io/omnistrate-oss/customer-portal`) and its tags are built by `package.yml` and do not change.

## Image

| Field     | Value                                                                                         |
| --------- | --------------------------------------------------------------------------------------------- |
| Image     | `ghcr.io/omnistrate-oss/customer-portal-nebius-console`                                       |
| Tags      | `<full commit SHA>` for every build, and `nebius-console-latest` for the newest build         |
| Platforms | `linux/amd64` and `linux/arm64`                                                               |
| Workflow  | `.github/workflows/package-nebius-console.yml`, which runs on every push to this branch       |
| Digest    | The workflow summary of each run records the digest; `nebius-console-image-changelog.md` maps digests to features |
| Port      | 8080                                                                                          |
| User      | `node`, UID 1000 and GID 1000                                                                 |

A push that changes only files under `docs/` builds no image. Every other push builds one, and its commit SHA becomes a tag.

## Runtime configuration

One image serves any environment. No value is fixed at build time except `PORTAL_CONSOLE_LAYOUT`, which defaults to `nebius` in this image and can still be overridden at run time.

The table lists every variable that the server and the browser bundle read. The last column says what an Omnistrate hosted portal sets.

| Variable                          | Read by                   | Required | Default in the image           | Set by an Omnistrate hosted portal                                                   |
| --------------------------------- | ------------------------- | -------- | ------------------------------ | ------------------------------------------------------------------------------------ |
| `PROVIDER_EMAIL`                  | Server                    | Yes      | None                           | Yes. It is `apikey@apikeys.invalid` when the portal signs in with an org API key.    |
| `PROVIDER_PASSWORD`               | Server                    | Yes      | None                           | Yes. It is the org API key set as the portal's API key, or a key Omnistrate creates. |
| `PROVIDER_HASHED_PASS`            | Server                    | No       | None                           | No. The code reads it only when `PROVIDER_PASSWORD` is missing; it is deprecated.    |
| `YOUR_SAAS_DOMAIN_URL`            | Server                    | Yes      | None                           | Yes, from the portal endpoint.                                                       |
| `YOUR_SAAS_DOMAIN_ALIAS`          | Server                    | No       | None                           | No. It overrides `YOUR_SAAS_DOMAIN_URL` in links when set.                           |
| `ENVIRONMENT_TYPE`                | Server and proxy          | No       | `PROD` when unset              | Yes, from the portal's environment type.                                             |
| `PORTAL_CONSOLE_LAYOUT`           | Server, at request time   | No       | `nebius`                       | No. Omnistrate passes no custom variables, so the image default applies.             |
| `NEXT_PUBLIC_BACKEND_BASE_DOMAIN` | Server, at run time       | No       | `https://api.omnistrate.cloud` | No.                                                                                  |
| `MAIL_USER_EMAIL`                 | Server                    | Yes      | None                           | Yes, from the Sender Email Configuration or Omnistrate's mailer.                     |
| `MAIL_USER_PASSWORD`              | Server                    | Yes      | None                           | Yes, from the same source.                                                           |
| `MAIL_SMTP_HOST`                  | Server                    | No       | `smtp.gmail.com`               | Yes.                                                                                 |
| `MAIL_SMTP_PORT`                  | Server                    | No       | `587`                          | Yes.                                                                                 |
| `MAIL_FROM`                       | Server                    | No       | `MAIL_USER_EMAIL`              | Yes.                                                                                 |
| `NODE_INDEX`                      | Server                    | No       | None                           | Yes, per replica. The mail job runs only where it is unset or `0`.                   |
| `POD_IP`                          | Server                    | No       | Empty                          | Yes. The proxy sends it as the `SaaSBuilder-IP` header.                              |
| `GOOGLE_ANALYTICS_TAG_ID`         | Server-rendered layout    | No       | None                           | Yes, when the portal has a tag ID.                                                   |
| `GOOGLE_RECAPTCHA_SITE_KEY`       | Server-rendered pages     | No       | None                           | Only when configured.                                                                |
| `GOOGLE_RECAPTCHA_SECRET_KEY`     | Server                    | No       | None                           | Only when configured.                                                                |
| `DISABLE_PASSWORD_LOGIN`          | Server-rendered pages     | No       | Password login enabled         | Yes, from the portal's password login setting.                                       |
| `AWS_ACCOUNT_ID`                  | Server                    | No       | None                           | No. It fills account setup templates when set.                                       |
| `GCP_PROJECT_ID`                  | Server                    | No       | None                           | No. It fills account setup templates when set.                                       |
| `GCP_PROJECT_NUMBER`              | Server                    | No       | None                           | No. It fills account setup templates when set.                                       |
| `APP_VERSION`                     | Server                    | No       | `nebius-console-<commit SHA>`  | No. The workflow sets it as a build argument.                                        |
| `NODE_ENV`                        | Server                    | No       | `production`                   | No.                                                                                  |

### Build-time inlining of NEXT_PUBLIC values

Next.js inlines `NEXT_PUBLIC_*` values that exist at build time. The image build sets none, because `.dockerignore` keeps every `.env` file out of the build context and the workflow passes no such build argument. The result is the following:

- The server bundle keeps `process.env.NEXT_PUBLIC_BACKEND_BASE_DOMAIN` as a run-time lookup, so a container can point the server at another backend by setting it.
- The browser bundle falls back to `https://api.omnistrate.cloud`, which is the Omnistrate hosted backend. The browser never calls that domain directly. Every API call goes through the server proxy at `/api/action`, which adds the token from the httpOnly cookie and removes credential parameters from instance and snapshot responses.

### PORTAL_CONSOLE_LAYOUT

The Dockerfile takes the build argument `PORTAL_CONSOLE_LAYOUT_DEFAULT` and sets it as `ENV PORTAL_CONSOLE_LAYOUT`. The master image is built without that argument, so its value is empty and it keeps the default portal layout. This workflow builds with `PORTAL_CONSOLE_LAYOUT_DEFAULT=nebius`. The server reads the variable on every request, so `-e PORTAL_CONSOLE_LAYOUT=default` switches a running container back to the default layout.

## Run the image locally

Create an env file outside the repository with the variables from the table, for example:

```bash
PROVIDER_EMAIL=apikey@apikeys.invalid
PROVIDER_PASSWORD=<org API key>
ENVIRONMENT_TYPE=DEV
YOUR_SAAS_DOMAIN_URL=http://localhost:3014
NODE_INDEX=1
```

Then run the image and open `http://localhost:3014`:

```bash
docker run --rm --env-file <env file> -p 3014:8080 ghcr.io/omnistrate-oss/customer-portal-nebius-console:<commit SHA>
```

`NODE_INDEX=1` keeps the mail job off when no mail settings are given.

## How Omnistrate runs a custom portal image

An Omnistrate org has one customer portal per environment type, such as `DEV` and `PROD`. Every service environment of that type uses the same portal. A custom image therefore applies to every service in that environment type.

- Omnistrate pulls the image from `ghcr.io` only. The registry field of the API is ignored, and the console form fixes it to `ghcr.io`.
- The image must be public. The portal configuration has no field for registry credentials.
- The portal container listens on port 8080. Omnistrate checks health with a TCP check on that port through its sidecar, so the image needs no health endpoint.
- Omnistrate runs the container with UID 1000 and GID 1000, which matches the image's `node` user.
- Omnistrate accepts a custom image only together with a custom Sender Email Configuration (SMTP settings).
- Omnistrate sets only the variables in the table above. It does not pass custom variables, which is why this image sets `PORTAL_CONSOLE_LAYOUT=nebius` itself.
- The console form accepts `name:tag` and rejects `@sha256:` digests. Use the commit SHA tag, which identifies one build, and record its digest in the changelog. Do not set `nebius-console-latest` on a portal, because a node that already has a tag cached may not pull it again.

## Set the image on a portal

These steps change a live portal. Only the portal owner should run them.

1. Confirm that the package is public. It was created public on 2026-12-02, and `docker pull` works without credentials. If it ever shows as private, open https://github.com/orgs/omnistrate-oss/packages/container/package/customer-portal-nebius-console, choose Package settings, and under Danger Zone choose Change visibility and then Public.
2. Choose the commit SHA tag to deploy from `nebius-console-image-changelog.md` or from the workflow summary.
3. Open https://omnistrate.cloud/saas-portal (Tenant Management, then Customer Portal) and edit the row for the environment type. For the Kafka Prod environment `se-8wvb5uBb7d`, that is the `PROD` row.
4. Set Configuration Profile to Custom Customer Portal.
5. Under Image Configuration, set Image Name/Tag to `omnistrate-oss/customer-portal-nebius-console:<commit SHA>`. Wait until the form reports that the image is accessible.
6. Under Sender Email Configuration, enter the SMTP username, password, host, port and From address. Omnistrate rejects a custom image while the portal uses the default sender email, so this step is required.
7. Choose Save, and wait until the portal status returns to Running.
8. Open the portal URL and sign in. Check the console pages and the Billing page.

To roll back, edit the same row and set Configuration Profile back to Default, or set the previous commit SHA tag.

The same change through the API is `PATCH https://api.omnistrate.cloud/2022-09-01-00/saas-portal/PROD` with `imageConfig` set to `{"imageRegistry": "ghcr.io", "imageName": "omnistrate-oss/customer-portal-nebius-console", "imageTag": "<commit SHA>"}` and `emailConfig` set to the SMTP settings. The API changes only the fields in the body, and it returns an error for a custom image when neither the body nor the portal has a custom `emailConfig`.

## Security

- The image holds no secret. The build context excludes every `.env` file, the build arguments are `APP_VERSION` and `PORTAL_CONSOLE_LAYOUT_DEFAULT` only, and credentials reach the container as run-time variables.
- The container runs as the non-root user `node` (UID 1000), set numerically so Kubernetes can enforce `runAsNonRoot`.
- The runner stage upgrades the Alpine packages and removes npm, npx, corepack and yarn, which the server does not use.
- The workflow scans every image with Trivy and fails on a critical finding that has a fix.
- The API proxy at `/api/action` keeps stripping credential parameters from instance and snapshot responses.
