# NMC² console: per-service tab contract

This file defines the contract between the NMC² customer portal (branch
`nmc2-console-layout` of omnistrate-oss/customer-portal) and the Omnistrate
plans of the NMC² services. Each extra tab in the portal runs or reads an Omnistrate custom
workflow on the instance. The plan implements the workflow; the portal renders
its result.

## How a workflow returns data

Every custom workflow runs a short-lived Pod in the instance namespace. The Pod
writes one JSON document (at most 4000 bytes) to its termination message. The
workflow exposes it as the output parameter `result`, and the Pod phase as
`phase`:

```yaml
outputParameters:
  result: "$tasks.runpod.resource.status.containerStatuses.0.state.terminated.message"
  phase: "$tasks.runpod.resource.status.phase"
```

Every result has `"ok": true` or `"ok": false`. When `ok` is false the result
has `"error": "<message>"` and nothing else. Lists are capped so the document
stays under 4000 bytes; a capped list sets `"truncated": true`.

Verbs are declared in the plan in camelCase (for example `listBuckets`). The
portal refers to them in upper case (`LISTBUCKETS`), as the Nebius console does.

## Services

### Object Storage (RustFS)

- Match: service name matches `/rustfs/i`. Console slug: `object-storage`.
- Endpoints on the instance: `s3` (S3 API, HTTPS 443, path-style requests) and
  `console` (RustFS console UI at `https://<console host>/rustfs/console/`).
- Instance parameters: `rootUser` (exported), `rootPassword` (never exported),
  `storageSize` (for example `20Gi`).

| Verb | Parameters | Result |
|---|---|---|
| `listBuckets` | none | `{"ok":true,"buckets":[{"name":"data","created":"2026-12-18T11:00:28Z","objects":12,"sizeBytes":5242880}],"totalObjects":12,"totalSizeBytes":5242880,"truncated":false}` |
| `createBucket` | `bucketName` (3 to 63 lowercase letters, digits, dots, hyphens) | `{"ok":true,"bucket":"data"}` |
| `deleteBucket` | `bucketName` (the bucket must be empty) | `{"ok":true,"bucket":"data"}` |

Tabs: Buckets (list, create, delete empty bucket, total usage against
`storageSize`), Connect (S3 endpoint, region `us-east-1`, path-style note,
snippets for the AWS CLI, boto3 and rclone using `rootUser` and a placeholder
for the secret key), Console (link to the RustFS console).

### Batch Scheduling (Armada)

- Match: service name matches `/armada/i`. Console slug: `batch`.
- Endpoints on the instance: `api` (Armada REST API, HTTPS 443) and `lookout`
  (Lookout UI, HTTPS 443, basic auth as `admin`).
- Instance parameters: `adminPassword` (never exported).

| Verb | Parameters | Result |
|---|---|---|
| `listQueues` | none | `{"ok":true,"queues":[{"name":"smoke","priorityFactor":1,"cordoned":false}],"truncated":false}` |
| `createQueue` | `queueName` (1 to 63 lowercase letters, digits, hyphens), `priorityFactor` (optional, default 1) | `{"ok":true,"queue":"smoke"}` |
| `listJobs` | none (the 25 most recent jobs) | `{"ok":true,"jobs":[{"jobId":"01m9...","queue":"smoke","jobSet":"rest-1","state":"SUCCEEDED","submitted":"2026-12-16T05:20:01Z"}],"truncated":false}` |

Tabs: Queues (list, create), Jobs (recent jobs with state), Connect (REST API
URL, a `curl` job-submission example, armadactl config snippet), Lookout (link
to the Lookout UI).

### Slurm Clusters (Soperator)

- Match: service name matches `/soperator|slurm/i`. Console slug: `slurm`.
- The plan is still being built. Its verbs will be `slurmNodes` and
  `slurmJobs`:

| Verb | Parameters | Result |
|---|---|---|
| `slurmNodes` | none | `{"ok":true,"nodes":[{"name":"worker-0","state":"idle","cpus":4,"memoryMb":15000,"partitions":["main"]}],"truncated":false}` |
| `slurmJobs` | none | `{"ok":true,"jobs":[{"jobId":"12","name":"hello","user":"root","state":"COMPLETED","nodes":"worker-0","elapsed":"00:00:02"}],"truncated":false}` |

Tabs: Nodes, Jobs, Connect (SSH to the login node). A tab whose verb is not in
the instance plan's supported operations must show a short "not available for
this plan version" state instead of failing.
