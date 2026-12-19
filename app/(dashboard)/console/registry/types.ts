import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";
import { ResourceInstance } from "src/types/resourceInstance";

/**
 * A service registry entry describes how one managed service appears in the console
 * layout: its navigation entry, its list columns, how the offering's API parameters
 * are grouped and labelled in the create form, and which detail tabs it shows.
 *
 * The registry never lists API parameters exhaustively. The create and settings forms
 * render every parameter that the offering's CREATE or UPDATE API returns; the registry
 * only orders, groups and labels them. Parameters that no section names appear under
 * "Additional parameters".
 */

export type ConsoleNavSectionId = "storage" | "compute";

export type ConsoleNavSection = {
  id: ConsoleNavSectionId;
  label: string;
};

export type ConsoleListColumn =
  | { kind: "name"; header: string }
  | { kind: "status"; header: string }
  | { kind: "plan"; header: string }
  | { kind: "created"; header: string }
  | {
      kind: "param";
      header: string;
      /** Key of the instance result parameter to show */
      paramKey: string;
      /** Formats the raw value; the default renders it as text */
      format?: (value: unknown) => string;
      /** Derives the value from all result parameters instead of reading paramKey */
      getValue?: (params: Record<string, unknown>) => unknown;
    };

/**
 * "sourceRanges" is a text field for comma-separated IPv4 CIDR ranges. It suggests the viewer's
 * current address and asks for a confirmation before it accepts 0.0.0.0/0.
 */
export type ConsoleFieldWidget = "text" | "number" | "select" | "segmented" | "password" | "cards" | "sourceRanges";

/** Content of one option in a "cards" widget */
export type ConsoleOptionCard = { title: string; lines: string[] };

export type ConsoleFieldOverride = {
  label?: string;
  description?: string;
  widget?: ConsoleFieldWidget;
  /** Unit shown next to a number input, for example "GiB" */
  unit?: string;
  /** Range for numbers and segmented controls. The customer API does not return limits. */
  min?: number;
  max?: number;
  /** Display labels for option values */
  optionLabels?: Record<string, string>;
  /**
   * Options to offer when the API returns none for this parameter. The API's options and
   * labeled options take precedence; this keeps selects usable against backends that omit them.
   */
  options?: string[];
  /** Asks for the value twice and checks that both entries match */
  confirm?: boolean;
  /** Title and detail lines per option value, for the "cards" widget */
  optionCards?: Record<string, ConsoleOptionCard>;
  /**
   * Shows the field only when this holds for the current form values. In settings, the values
   * also hold the instance's result parameters, so a field can depend on a create-only one.
   */
  visibleWhen?: (values: Record<string, string>) => boolean;
  /** Requires a value when this holds for the current form values, for example only for public access */
  requiredWhen?: (values: Record<string, string>) => boolean;
  /**
   * Checks a non-empty value of a visible field and returns an error message, or undefined when the
   * value is valid. It runs before the API's regex, so that its message is the one shown.
   */
  validate?: (value: string, values: Record<string, string>) => string | undefined;
  /**
   * Sends an empty string when the field is empty. Omnistrate does not fill in defaults for
   * omitted inputs, so a plan that reads an empty string as "none" needs the key to be present.
   */
  sendEmpty?: boolean;
  /**
   * Orders the options from oldest to newest when the API's order is not reliable, for example
   * versions in a map. Settings relies on that order for `onlyIncrease` selects.
   */
  compareOptions?: (a: string, b: string) => number;
  /** Hides the field when the offering also has this parameter, which supersedes it */
  hiddenWhenParamPresent?: string;
  /**
   * In settings, the values each current value may change to (the current value included).
   * A value with no other target is shown but cannot be changed.
   */
  transitions?: Record<string, string[]>;
  /**
   * In settings, the value cannot go below the current value, for example disk size. For a
   * select, options listed before the current one are hidden, which suits version upgrades.
   */
  onlyIncrease?: boolean;
};

export type ConsoleFormSection = {
  title?: string;
  /** API parameter keys in display order */
  params: string[];
};

/**
 * A group of two-state parameters shown as one searchable checkbox list, for example
 * PostgreSQL extensions whose parameters take "present" or "absent". The parameters stay
 * out of the regular sections and out of "Additional parameters".
 */
export type ConsoleCheckboxGroup = {
  id: string;
  title: string;
  description?: string;
  /** Selects the API parameters that belong to the group */
  match: (paramKey: string) => boolean;
  checkedValue: string;
  uncheckedValue: string;
  /** Item name and summary, derived from the API parameter */
  describe: (param: { key: string; displayName: string; description: string }) => { name: string; summary: string };
  /** Display order and grouping by item name. Items in no category appear under "Other". */
  categories?: { title: string; items: string[] }[];
  searchPlaceholder?: string;
  /** Confirmation shown in settings before checked items are unchecked */
  uncheckConfirmation?: (names: string[]) => { title: string; message: string };
};

export type ConsoleConnectionDetails = {
  host: string;
  port: number;
  database: string;
  username: string;
};

export type ConsoleExtraTabProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  connection?: ConsoleConnectionDetails;
  /** Reloads the instance, for example while a custom workflow run is in progress */
  refetchInstance: () => void;
};

/** A detail tab that appears only when `when` holds for the instance's result parameters */
export type ConsoleExtraTab = {
  id: string;
  label: string;
  when: (params: Record<string, unknown>) => boolean;
  component: FC<ConsoleExtraTabProps>;
};

export type ConsoleDetailTabId = "overview" | "connection" | "monitoring" | "logs" | "backups" | "settings";

export type ConsoleConnectionConfig = {
  /** URI scheme used in the example connection string, for example "postgresql". Without it no URI is shown. */
  scheme?: string;
  defaultPort: number;
  usernameParam?: string;
  databaseParam?: string;
  /** Example CLI command; {host}, {port}, {username} and {database} are replaced */
  cliTemplate?: string;
  /**
   * A result parameter that holds the address clients connect to, such as Kafka's bootstrap
   * servers. It is shown above the endpoints and replaces {address} in `clientConfig`. The
   * primary endpoint's host and port stand in for it while the parameter is missing.
   */
  address?: { param: string; label: string; description: string };
  /** A result parameter that holds the PEM certificate of the CA that signs the server certificates */
  caCertificate?: { param: string; fileName: string; description: string };
  /** Example client configuration; {address} and {username} are replaced */
  clientConfig?: { title: string; description: string; template: string };
  /**
   * Protocols that each endpoint serves, by port. With this set, the endpoints table lists every
   * port of an endpoint with its protocol, such as ClickHouse's HTTPS and native ports.
   */
  portLabels?: Record<number, string>;
  /** Text shown under the endpoints table, for example how clients verify the TLS certificate */
  endpointsDescription?: string;
  /**
   * How this service's clients verify the server certificate against the host name with the
   * system trust store, for example "psql with sslmode=verify-full". Services with network access
   * show it in the TLS statement of the Connection tab.
   */
  tlsVerification?: string;
  /**
   * Labels of the plan's named endpoints by key, such as "Writer (pooled)" for pooledWriter. The
   * endpoints table lists the labelled endpoints in this order after the primary endpoint.
   */
  endpointLabels?: Record<string, string>;
  /**
   * Keys of the endpoints that serve reads from standbys. They are shown only in the deployment
   * modes listed in readerEndpointModes. The default is ["reader"].
   */
  readerEndpoints?: string[];
  /**
   * A result parameter whose value names the host that clients connect to, as a URL or as
   * host:port. It replaces {host} in `clientExamples`. The primary endpoint's host stands in for
   * it while the parameter is missing.
   */
  hostParam?: string;
  /**
   * Example client commands; {host} is replaced. They never include a password. An example with
   * `modes` is shown only in those deployment modes, such as the per-node host names of an HA cluster.
   */
  clientExamples?: { title: string; description: string; template: string; modes?: string[] }[];
};

export type ConsoleServiceDefinition = {
  /** URL segment, for example "object-storage" */
  slug: string;
  navLabel: string;
  navSection: ConsoleNavSectionId;
  icon: FC<SVGIconProps>;
  /** List page heading */
  title: string;
  /** Create page heading */
  createTitle: string;
  entity: { singular: string; plural: string };
  /** Text for the empty state and the create page side panel */
  description: string;
  /** Selects the offerings that belong to this service */
  match: { serviceIds?: string[]; serviceNamePattern?: RegExp };
  /** URL key of the resource to create when the plan has several resources; the first one otherwise */
  resourceKey?: string;
  /** Custom tag key that stores the instance name. Instances without the tag show their ID. */
  nameTagKey: string;
  /** Prefix for generated default names */
  namePrefix: string;
  /**
   * The plan offers private or public network access (omnistrate/nebius-poc#46) through the
   * networkAccess and allowedSourceRanges parameters and reports networkAccess as a result
   * parameter. With this set, the registry adds the Network section to the create form, the
   * allowed source ranges to the overview and settings, and the mode to the overview and the
   * Connection tab. See withNetworkAccess in networkAccess.ts.
   */
  networkAccess?: boolean;
  list: { columns: ConsoleListColumn[] };
  create: {
    sections: ConsoleFormSection[];
    fields: Record<string, ConsoleFieldOverride>;
    checkboxGroups?: ConsoleCheckboxGroup[];
  };
  detail: {
    tabs: ConsoleDetailTabId[];
    /** Result parameters shown in the overview, in order. Other result parameters follow them. */
    overviewParams: string[];
    connection?: ConsoleConnectionConfig;
    /** Conditional tabs, shown after Connection when their condition holds */
    extraTabs?: ConsoleExtraTab[];
    /**
     * Backups through the instance snapshot API. With this set, the Backups tab lists, creates,
     * deletes and restores snapshots, and the delete dialog warns that backups are deleted.
     * Values from the instance's backup status take precedence over these defaults.
     */
    backups?: { periodHours: number; retentionDays: number; storageDescription?: string };
    /**
     * Deployment modes, such as single, HA with a standby, and HA with readable standbys. The
     * overview shows the mode, the connection tab shows the reader endpoint only in modes that
     * serve reads from it, and switchover is offered only in HA modes. Instances created before
     * the plan had the parameter get their mode from `legacyMode`.
     */
    deploymentModes?: {
      param: string;
      labels: Record<string, string>;
      haModes: string[];
      readerEndpointModes: string[];
      legacyMode: (params: Record<string, unknown>) => string | undefined;
      durabilityParam?: string;
      /**
       * How the members table from the describeMembers workflow reads. The defaults suit
       * database clusters: the title "DB instances", writer, standby and reader roles, and a
       * replication lag column.
       */
      members?: {
        title: string;
        roleLabels: Record<string, string>;
        showReplicationLag: boolean;
        /** Shows each member's ClickHouse Keeper role, when the result reports one */
        showKeeperRole?: boolean;
        /** Shows each member's replication queue length and delay, as ClickHouse replicas report them */
        showReplicationQueue?: boolean;
        /** Shows each member's gossip state from nodetool status, such as UN, as Cassandra nodes report it */
        showGossipState?: boolean;
      };
    };
    /** Custom workflow verbs that tabs run, by purpose */
    workflows?: Record<string, string>;
    /** Result parameters that the overview does not list, for example a certificate the Connection tab shows */
    hiddenOverviewParams?: string[];
    /**
     * Result parameter that states the network access ("private" or "public"). With it set, the
     * overview and the Connection tab follow it instead of the endpoints' networking type.
     */
    networkAccessParam?: string;
    /**
     * The resources that Omnistrate meters for an instance: the database VMs and their volumes.
     * The overview shows them without prices, because Omnistrate reports usage per service plan
     * only. vmCount gives the number of database VMs, one per member, for a deployment mode.
     */
    billing?: {
      nodePoolParam: string;
      storageParam: string;
      vmCount: (mode: string | undefined, params: Record<string, unknown>) => number;
    };
    /**
     * A statement shown in the overview, for example how a service without backups keeps its
     * data durable.
     */
    notice?: { title: string; text: string };
  };
};
