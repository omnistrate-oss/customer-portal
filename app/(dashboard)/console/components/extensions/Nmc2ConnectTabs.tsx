"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";
import { getResultParams } from "../../utils";
import { TabPlaceholder } from "../detail/ConsoleDetailParts";

import ConnectGuide from "./ConnectGuide";
import { getEndpointURL } from "./nmc2Resources";

/** The AWS region of the NMC² object stores; RustFS accepts it in request signatures */
const S3_REGION = "us-east-1";
const SECRET_PLACEHOLDER = "<root password>";
const ADMIN_PASSWORD_PLACEHOLDER = "<admin password>";

const hostOf = (url: string) => url.replace(/^https:\/\//, "");

const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce((text, [key, value]) => text.split(`{${key}}`).join(value), template);

/** How to reach an Object Storage instance with S3 clients */
export const ObjectStorageConnectTab: FC<ConsoleExtraTabProps> = ({ instance }) => {
  const endpoint = getEndpointURL(instance, "s3");
  const rootUser = String(getResultParams(instance).rootUser ?? "") || "<root user>";
  if (!endpoint) {
    return (
      <TabPlaceholder
        title="The S3 endpoint is not available yet"
        description="The endpoint appears here when the object store is running and reports its endpoints."
      />
    );
  }
  const values = { endpoint, rootUser, region: S3_REGION, secret: SECRET_PLACEHOLDER };
  return (
    <ConnectGuide
      title="Connect with an S3 client"
      intro="The object store speaks the Amazon S3 API over HTTPS. Sign requests with the root user as the access key and the root password as the secret key."
      testId="console-object-storage-connect"
      rows={[
        { label: "S3 endpoint", value: endpoint, copyText: endpoint },
        { label: "Region", value: S3_REGION, copyText: S3_REGION },
        { label: "Access key (root user)", value: rootUser, copyText: rootUser },
        { label: "Secret key", value: "The root password that you set when you created the object store" },
      ]}
      note="Use path-style requests, in which the bucket name follows the endpoint (https://endpoint/bucket/key). The endpoint has no wildcard host names, so virtual-hosted requests such as https://bucket.endpoint/key fail."
      snippets={[
        {
          title: "AWS CLI",
          description: "Creates a profile named nmc2 that uses path-style requests, then lists the buckets.",
          code: fill(
            [
              "aws configure set aws_access_key_id {rootUser} --profile nmc2",
              "aws configure set aws_secret_access_key '{secret}' --profile nmc2",
              "aws configure set region {region} --profile nmc2",
              "aws configure set s3.addressing_style path --profile nmc2",
              "aws s3 ls --profile nmc2 --endpoint-url {endpoint}",
            ].join("\n"),
            values
          ),
        },
        {
          title: "Python (boto3)",
          description:
            "Replace the secret key placeholder with the root password, or read it from an environment variable.",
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
              '    aws_secret_access_key="{secret}",',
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
  const api = getEndpointURL(instance, "api");
  if (!api) {
    return (
      <TabPlaceholder
        title="The API endpoint is not available yet"
        description="The endpoint appears here when the cluster is running and reports its endpoints."
      />
    );
  }
  const values = { api, host: hostOf(api), password: ADMIN_PASSWORD_PLACEHOLDER };
  return (
    <ConnectGuide
      title="Submit jobs"
      intro="Armada accepts jobs through its REST API. Requests use basic authentication as the admin user with the admin password that you set when you created the cluster."
      testId="console-armada-connect"
      rows={[
        { label: "REST API", value: api, copyText: api },
        { label: "User", value: "admin", copyText: "admin" },
        { label: "Password", value: "The admin password that you set when you created the cluster" },
      ]}
      note="A job goes to a queue, which must exist first. Create one on the Queues tab, for example smoke, and follow the jobs on the Jobs tab or in Lookout."
      snippets={[
        {
          title: "Submit a job with curl",
          description:
            "Submits one job to the queue smoke in the job set example-1. The job runs a busybox container that prints a line and exits.",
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
              '      "namespace": "default",',
              '      "podSpec": {',
              '        "restartPolicy": "Never",',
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
        {
          title: "armadactl configuration",
          description:
            "Save this as ~/.armadactl.yaml, then run armadactl get queues or armadactl submit job.yaml. armadactl uses gRPC on port 443 of the same host.",
          code: fill(
            [
              "currentContext: nmc2",
              "contexts:",
              "  nmc2:",
              "    armadaUrl: {host}:443",
              "    basicAuth:",
              "      username: admin",
              "      password: {password}",
            ].join("\n"),
            values
          ),
        },
      ]}
    />
  );
};

const LOGIN_ENDPOINT_KEYS = ["login", "ssh"];
const LOGIN_PLACEHOLDER = "<login node address>";

/** How to reach the login node of a Slurm cluster over SSH */
export const SlurmConnectTab: FC<ConsoleExtraTabProps> = ({ instance }) => {
  const loginURL = LOGIN_ENDPOINT_KEYS.map((key) => getEndpointURL(instance, key)).find(Boolean) || "";
  // SSH has no scheme or port in the address; the helper adds https:// for web endpoints
  const host = loginURL ? hostOf(loginURL).replace(/:\d+$/, "") : LOGIN_PLACEHOLDER;
  return (
    <ConnectGuide
      title="Connect to the login node"
      intro="You work on the cluster from its login node over SSH. The login node accepts the SSH public keys that the cluster was created with."
      testId="console-slurm-connect"
      rows={[
        {
          label: "Login node",
          value: loginURL ? host : "Not reported by this plan version yet",
          copyText: loginURL ? host : undefined,
        },
        { label: "Port", value: "22" },
        { label: "User", value: "root" },
      ]}
      note={
        loginURL
          ? undefined
          : "This plan version does not report the address of the login node yet. The commands below use a placeholder until it does."
      }
      snippets={[
        {
          title: "SSH",
          description: "Use the private key that matches one of the cluster's public keys.",
          code: `ssh -i ~/.ssh/id_ed25519 root@${host}`,
        },
        {
          title: "Check the cluster",
          description: "On the login node, list the partitions and nodes, then run a command on one node.",
          code: ["sinfo", "srun -N1 hostname", "squeue"].join("\n"),
        },
      ]}
    />
  );
};
