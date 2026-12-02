/**
 * Custom workflow verbs that the console layout runs and reads. The portal server returns
 * workflow runs only for these verbs, and the console registry refers to them by purpose.
 */
export const CONSOLE_WORKFLOW_VERBS = {
  listVectorIndexes: "VECTORLISTINDEXES",
  createVectorIndex: "VECTORCREATEINDEX",
  // Deployment modes contract (omnistrate/nebius-poc#10): workflow keys describeMembers and switchover
  describeMembers: "DESCRIBEMEMBERS",
  switchover: "SWITCHOVER",
  // Point-in-time recovery (omnistrate/nebius-poc#15)
  recoveryWindow: "RECOVERYWINDOW",
  // Kafka plan (omnistrate/nebius-poc#27): topics and users
  listTopics: "LISTTOPICS",
  createTopic: "CREATETOPIC",
  deleteTopic: "DELETETOPIC",
  listUsers: "LISTUSERS",
  createUser: "CREATEUSER",
  deleteUser: "DELETEUSER",
  // ClickHouse plan (omnistrate/nebius-poc#43): databases, tables and read-only queries
  listTables: "LISTTABLES",
  runQuery: "RUNQUERY",
  createDatabase: "CREATEDATABASE",
  dropDatabase: "DROPDATABASE",
  // Cassandra plan (omnistrate/nebius-poc#35): keyspaces and Reaper repairs
  listKeyspaces: "LISTKEYSPACES",
  createKeyspace: "CREATEKEYSPACE",
  describeRepairs: "DESCRIBEREPAIRS",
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
