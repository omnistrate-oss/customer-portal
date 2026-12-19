"use client";

import { FC, useState } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";
import { getResultParams } from "../../utils";
import { TabPlaceholder } from "../detail/ConsoleDetailParts";

import ConnectGuide from "./ConnectGuide";
import { getEndpointURL } from "./nmc2Resources";
import SecretValue from "./SecretValue";

/** The AWS region of the NMC² object stores; RustFS accepts it in request signatures */
const S3_REGION = "us-east-1";
const SECRET_PLACEHOLDER = "<root password>";
const ADMIN_PASSWORD_PLACEHOLDER = "<admin password>";

const hostOf = (url: string) => url.replace(/^https:\/\//, "");

/** The value for use inside single quotes in a POSIX shell */
const shellQuoted = (value: string) => value.split("'").join("'\\''");
/** The value for use inside double quotes in Python */
const pythonQuoted = (value: string) => value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

/** An exported password from the instance's result parameters, or an empty string */
const exportedSecret = (params: Record<string, unknown>, key: string) =>
  typeof params[key] === "string" ? (params[key] as string) : "";

const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce((text, [key, value]) => text.split(`{${key}}`).join(value), template);

/** How to reach an Object Storage instance with S3 clients */
export const ObjectStorageConnectTab: FC<ConsoleExtraTabProps> = ({ instance }) => {
  // Snippets show the real secret key only while it is revealed
  const [revealed, setRevealed] = useState(false);
  const params = getResultParams(instance);
  const endpoint = getEndpointURL(instance, "s3");
  const rootUser = String(params.rootUser ?? "") || "<root user>";
  const rootPassword = exportedSecret(params, "rootPassword");
  const showSecret = revealed && !!rootPassword;
  if (!endpoint) {
    return (
      <TabPlaceholder
        title="The S3 endpoint is not available yet"
        description="The endpoint appears here when the object store is running and reports its endpoints."
      />
    );
  }
  const secret = showSecret ? rootPassword : SECRET_PLACEHOLDER;
  const values = {
    endpoint,
    rootUser,
    region: S3_REGION,
    secret,
    shellSecret: shellQuoted(secret),
    pythonSecret: pythonQuoted(secret),
  };
  return (
    <ConnectGuide
      title="Connect with an S3 client"
      intro="The object store speaks the Amazon S3 API over HTTPS. Sign requests with the root user as the access key and the root password as the secret key."
      testId="console-object-storage-connect"
      rows={[
        { label: "S3 endpoint", value: endpoint, copyText: endpoint },
        { label: "Region", value: S3_REGION, copyText: S3_REGION },
        { label: "Access key (root user)", value: rootUser, copyText: rootUser },
        {
          label: "Secret key (root password)",
          value: (
            <SecretValue
              value={rootPassword}
              revealed={revealed}
              onToggle={() => setRevealed((current) => !current)}
              label="secret key"
              testId="console-object-storage-secret"
            />
          ),
        },
      ]}
      note="Use path-style requests, in which the bucket name follows the endpoint (https://endpoint/bucket/key). The endpoint has no wildcard host names, so virtual-hosted requests such as https://bucket.endpoint/key fail."
      snippets={[
        {
          title: "AWS CLI",
          description: "Creates a profile named nmc2 that uses path-style requests, then lists the buckets.",
          code: fill(
            [
              "aws configure set aws_access_key_id {rootUser} --profile nmc2",
              "aws configure set aws_secret_access_key '{shellSecret}' --profile nmc2",
              "aws configure set region {region} --profile nmc2",
              "aws configure set s3.addressing_style path --profile nmc2",
              "aws s3 ls --profile nmc2 --endpoint-url {endpoint}",
            ].join("\n"),
            values
          ),
        },
        {
          title: "Python (boto3)",
          description: showSecret
            ? "Uses the root password. Keep the script private, or read the key from an environment variable."
            : "Shows the secret key as a placeholder. Show the password above to fill it in, or read it from an environment variable.",
          code: fill(
            [
              "import boto3",
              "from botocore.config import Config",
              "",
              "s3 = boto3.client(",
              '    "s3",',
              '    endpoint_url="{endpoint}",',
              '    region_name="{region}",',
              '    aws_access_key_id="{rootUser}",',
              '    aws_secret_access_key="{pythonSecret}",',
              '    config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),',
              ")",
              'print([bucket["Name"] for bucket in s3.list_buckets()["Buckets"]])',
            ].join("\n"),
            values
          ),
        },
        {
          title: "rclone",
          description: "Add this remote to rclone.conf, then run rclone lsd nmc2: to list the buckets.",
          code: fill(
            [
              "[nmc2]",
              "type = s3",
              "provider = Other",
              "endpoint = {endpoint}",
              "region = {region}",
              "access_key_id = {rootUser}",
              "secret_access_key = {secret}",
              "force_path_style = true",
            ].join("\n"),
            values
          ),
        },
      ]}
    />
  );
};

/** How to reach a Batch Scheduling instance through the REST API and armadactl */
export const ArmadaConnectTab: FC<ConsoleExtraTabProps> = ({ instance }) => {
  // The curl example shows the real password only while it is revealed
  const [revealed, setRevealed] = useState(false);
  const adminPassword = exportedSecret(getResultParams(instance), "adminPassword");
  const showSecret = revealed && !!adminPassword;
  const api = getEndpointURL(instance, "api");
  if (!api) {
    return (
      <TabPlaceholder
        title="The API endpoint is not available yet"
        description="The endpoint appears here when the cluster is running and reports its endpoints."
      />
    );
  }
  // Jobs run in the instance's own namespace, which is named after the instance ID
  const values = {
    api,
    namespace: instance.id || "<instance ID>",
    password: shellQuoted(showSecret ? adminPassword : ADMIN_PASSWORD_PLACEHOLDER),
  };
  return (
    <ConnectGuide
      title="Submit jobs"
      intro="Armada accepts jobs through its REST API. Requests use basic authentication as the admin user with the admin password shown below."
      testId="console-armada-connect"
      rows={[
        { label: "REST API", value: api, copyText: api },
        { label: "User", value: "admin", copyText: "admin" },
        {
          label: "Password",
          value: (
            <SecretValue
              value={adminPassword}
              revealed={revealed}
              onToggle={() => setRevealed((current) => !current)}
              label="password"
              testId="console-armada-password"
            />
          ),
        },
      ]}
      note={`A job goes to a queue, which must exist first. Create one on the Queues tab, for example smoke, and follow the jobs on the Jobs tab or in Lookout. Jobs run in this cluster's namespace, ${values.namespace}, with the priority class armada-default. armadactl talks to Armada over gRPC, which this plan does not expose yet, so use the REST API for now.`}
      snippets={[
        {
          title: "Submit a job with curl",
          description:
            "Submits one job to the queue smoke in the job set example-1. The job runs a busybox container in this cluster's namespace that prints a line and exits.",
          code: fill(
            [
              "curl -sS -u 'admin:{password}' \\",
              "  -H 'Content-Type: application/json' \\",
              "  {api}/v1/job/submit \\",
              "  -d '{",
              '    "queue": "smoke",',
              '    "jobSetId": "example-1",',
              '    "jobRequestItems": [{',
              '      "priority": 1,',
              '      "namespace": "{namespace}",',
              '      "podSpec": {',
              '        "restartPolicy": "Never",',
              '        "priorityClassName": "armada-default",',
              '        "containers": [{',
              '          "name": "hello",',
              '          "image": "busybox:1.36",',
              '          "args": ["echo", "hello from Armada"],',
              '          "resources": {',
              '            "requests": {"cpu": "100m", "memory": "64Mi"},',
              '            "limits": {"cpu": "100m", "memory": "64Mi"}',
              "          }",
              "        }]",
              "      }",
              "    }]",
              "  }'",
            ].join("\n"),
            values
          ),
        },
      ]}
    />
  );
};

const SBATCH_EXAMPLE = [
  "cat > hello.sbatch <<'EOF'",
  "#!/bin/bash",
  "#SBATCH --job-name=hello",
  "#SBATCH --nodes=1",
  "#SBATCH --ntasks=1",
  "#SBATCH --time=00:01:00",
  "#SBATCH --output=hello-%j.out",
  "srun hostname",
  "EOF",
  "sbatch hello.sbatch",
  "squeue",
  "cat hello-*.out",
].join("\n");

/** How to reach the login node of a Slurm cluster over SSH, from the instance's login endpoint */
export const SlurmConnectTab: FC<ConsoleExtraTabProps> = ({ instance }) => {
  const loginURL = getEndpointURL(instance, "login");
  if (!loginURL) {
    return (
      <TabPlaceholder
        title="The login node is not available yet"
        description="The login node's address appears here when the cluster is running and reports its endpoints."
      />
    );
  }
  // The login endpoint serves SSH on port 22; the helper returns it as a URL, so only the host is kept
  const host = hostOf(loginURL).replace(/:\d+$/, "");
  return (
    <ConnectGuide
      title="Connect to the login node"
      intro="You work on the cluster from its login node over SSH as root. The login node accepts the SSH public key that you entered when you created the cluster."
      testId="console-slurm-connect"
      rows={[
        { label: "Login node", value: host, copyText: host },
        { label: "Port", value: "22" },
        { label: "User", value: "root" },
        { label: "Key", value: "The private key that matches the SSH public key of the cluster" },
      ]}
      snippets={[
        {
          title: "SSH",
          description: "Replace the key path with the private key that matches the public key you entered.",
          code: `ssh -i ~/.ssh/id_ed25519 root@${host}`,
        },
        {
          title: "Check the cluster",
          description: "On the login node, list the partitions and nodes, then run a command on one node.",
          code: ["sinfo", "srun -N1 hostname"].join("\n"),
        },
        {
          title: "Submit a batch job",
          description:
            "Writes a one-node batch script, submits it with sbatch, shows the queue, and prints the job's output when it has finished.",
          code: SBATCH_EXAMPLE,
        },
      ]}
    />
  );
};
