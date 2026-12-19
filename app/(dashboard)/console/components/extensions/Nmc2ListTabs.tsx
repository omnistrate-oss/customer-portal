"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";
import { formatRelativeTime } from "../../utils";
import { CellValue } from "../detail/ConsoleDetailParts";

import {
  ArmadaJob,
  getListedArmadaJobs,
  getListedSlurmJobs,
  getListedSlurmNodes,
  SlurmJob,
  SlurmNode,
} from "./nmc2Resources";
import StateChip from "./StateChip";
import WorkflowListTab from "./WorkflowListTab";

/** The 25 most recent jobs of a Batch Scheduling instance, from the listJobs workflow */
export const ArmadaJobsTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => (
  <WorkflowListTab<ArmadaJob>
    service={service}
    instance={instance}
    verb={service.detail.workflows?.listJobs}
    title="Recent jobs"
    what="The Jobs tab"
    emptyHint="Refresh to read the 25 most recent jobs."
    emptyText="No jobs yet"
    rowsNoun="jobs"
    parse={getListedArmadaJobs}
    getRowKey={(job) => job.jobId}
    testId="console-armada-jobs"
    columns={[
      { header: "Job ID", width: "minmax(0, 2fr)", render: (job) => <CellValue mono>{job.jobId}</CellValue> },
      { header: "Queue", width: "minmax(0, 1fr)", render: (job) => <CellValue>{job.queue || "-"}</CellValue> },
      { header: "Job set", width: "minmax(0, 1fr)", render: (job) => <CellValue>{job.jobSet || "-"}</CellValue> },
      { header: "State", width: "120px", render: (job) => <StateChip state={job.state} /> },
      {
        header: "Submitted",
        width: "120px",
        render: (job) => <CellValue secondary>{formatRelativeTime(job.submitted)}</CellValue>,
      },
    ]}
  />
);

/** Nodes of a Slurm cluster, from the slurmNodes workflow */
export const SlurmNodesTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => (
  <WorkflowListTab<SlurmNode>
    service={service}
    instance={instance}
    verb={service.detail.workflows?.slurmNodes}
    title="Nodes"
    what="The Nodes tab"
    emptyHint="Refresh to read the nodes of this cluster."
    emptyText="No nodes"
    rowsNoun="nodes"
    parse={getListedSlurmNodes}
    getRowKey={(node) => node.name}
    testId="console-slurm-nodes"
    columns={[
      { header: "Name", width: "minmax(0, 2fr)", render: (node) => <CellValue mono>{node.name}</CellValue> },
      { header: "State", width: "110px", render: (node) => <StateChip state={node.state} /> },
      { header: "CPUs", width: "80px", render: (node) => <CellValue>{node.cpus ?? "-"}</CellValue> },
      {
        header: "Memory",
        width: "110px",
        render: (node) => (
          <CellValue>{node.memoryMb === undefined ? "-" : `${(node.memoryMb / 1024).toFixed(1)} GiB`}</CellValue>
        ),
      },
      {
        header: "Partitions",
        width: "minmax(0, 1fr)",
        render: (node) => <CellValue secondary>{node.partitions.join(", ") || "-"}</CellValue>,
      },
    ]}
  />
);

/** Jobs of a Slurm cluster, from the slurmJobs workflow */
export const SlurmJobsTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => (
  <WorkflowListTab<SlurmJob>
    service={service}
    instance={instance}
    verb={service.detail.workflows?.slurmJobs}
    title="Jobs"
    what="The Jobs tab"
    emptyHint="Refresh to read the running, pending and recently finished jobs of this cluster."
    emptyText="No jobs. Slurm accounting is off on this cluster, so finished jobs are listed for 10 minutes only."
    rowsNoun="jobs"
    parse={getListedSlurmJobs}
    getRowKey={(job) => job.jobId}
    testId="console-slurm-jobs"
    columns={[
      { header: "Job ID", width: "90px", render: (job) => <CellValue mono>{job.jobId}</CellValue> },
      { header: "Name", width: "minmax(0, 1fr)", render: (job) => <CellValue>{job.name || "-"}</CellValue> },
      { header: "User", width: "100px", render: (job) => <CellValue>{job.user || "-"}</CellValue> },
      { header: "State", width: "130px", render: (job) => <StateChip state={job.state} /> },
      {
        header: "Nodes",
        width: "minmax(0, 1fr)",
        render: (job) => <CellValue secondary>{job.nodes || "-"}</CellValue>,
      },
      { header: "Elapsed", width: "100px", render: (job) => <CellValue secondary>{job.elapsed || "-"}</CellValue> },
    ]}
  />
);
