/**
 * Custom workflow verbs that the console layout runs and reads. The portal server returns
 * workflow runs only for these verbs, and the console registry refers to them by purpose.
 */
export const CONSOLE_WORKFLOW_VERBS = {
  // The NMC² tab contract (docs/nmc2-tab-contract.md). The plans declare
  // the verbs in camelCase, for example listBuckets; the portal compares them in upper case.
  // Object Storage (RustFS)
  listBuckets: "LISTBUCKETS",
  createBucket: "CREATEBUCKET",
  deleteBucket: "DELETEBUCKET",
  // Batch Scheduling (Armada)
  listQueues: "LISTQUEUES",
  createQueue: "CREATEQUEUE",
  listJobs: "LISTJOBS",
  // Slurm Clusters (Soperator)
  slurmNodes: "SLURMNODES",
  slurmJobs: "SLURMJOBS",
  // Deployment modes contract (omnistrate/nebius-poc#10). The metrics events route reads
  // switchover runs, so the verb stays although no NMC² service runs it.
  switchover: "SWITCHOVER",
} as const;

export const CONSOLE_WORKFLOW_VERB_LIST: string[] = Object.values(CONSOLE_WORKFLOW_VERBS);

/** A workflow run as the portal server returns it to the console */
export type ConsoleWorkflowRunResponse = {
  executionId: string;
  verb: string;
  status: string;
  outputs: { phase?: string; result?: string } | null;
  startTime?: string;
  endTime?: string;
};
