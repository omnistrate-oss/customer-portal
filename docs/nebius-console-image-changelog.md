# Nebius console image changelog

Each entry maps one image of `ghcr.io/omnistrate-oss/customer-portal-nebius-console` to the console features it contains. Set a portal to the commit SHA tag of an entry, and use the digest to confirm which image runs. See `nebius-console-image.md` for the setup steps.

## f436af2de3a400c058cfb5beb793eb8b20b440b3

- Digest: `sha256:d4a6feadf3be445f685e3e967a75f1e7442313c0de41a18c12315f062eb85bad`
- Built: 2026-12-02 by workflow run https://github.com/omnistrate-oss/customer-portal/actions/runs/46842819340
- Platform digests: `linux/amd64` is `sha256:d724cfd3b9d1a5e1302c4d52591ed947f4172f578f1e50a16c3766a210bce163`, and `linux/arm64` is `sha256:d02444c9bef042755218da268f4e4a62bfe350aaf0c949615be36d8e59eec8f9`.
- Scan: Trivy 0.76.2 reports no critical findings, no OS package findings and no secrets. It reports 18 high findings in `tar` 7.5.22 (a node-gyp dependency) and `ws` 8.21.0 (a jsdom dependency).
- Verified: the image ran locally with the documented variables, and the PostgreSQL, MySQL, Kafka, ClickHouse and Cassandra pages, the Billing page and dark mode worked after sign-in.

Console features in this image:

- The Nebius-style console shell, with a region home, a dark theme and the Billing and Administration sections.
- PostgreSQL: list, create and detail pages, versions, extensions and the extension tabs, vector search with DiskANN indexes when vectorscale is present, pooled PgBouncer endpoints on the Connection tab, the database and PgBouncer pods on the Logs tab, and the Backups tab with the recovery window and point-in-time recovery.
- MySQL: the service pages and the Backups tab.
- Kafka: the service pages, disk sizes in steps of 93 GiB, and private or public network access.
- ClickHouse: the service pages, endpoints and members, and creating and dropping databases on the Databases & tables tab.
- Cassandra: the service pages, snapshot handling in the API proxy and the Repairs tab.
- Deployment modes for PostgreSQL and MySQL, and private and public network access for every console service.
- Backups that mark snapshots of deleted instances as not restorable.
- Billing: metered usage, rates and estimated cost per service, limited to the portal environment's subscriptions.
- Metrics: the registry types for console metrics dashboards and the Postgres dashboard declaration. The dashboards themselves are not in this image yet.
- The API proxy strips credentials from instance and snapshot responses.
