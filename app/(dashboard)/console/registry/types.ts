import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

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

export type ConsoleNavSectionId = "data-infrastructure";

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
    };

export type ConsoleFieldWidget = "text" | "number" | "select" | "segmented" | "password";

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
  /** Asks for the value twice and checks that both entries match */
  confirm?: boolean;
  /** In settings, the value cannot go below the current value, for example disk size */
  onlyIncrease?: boolean;
};

export type ConsoleFormSection = {
  title?: string;
  /** API parameter keys in display order */
  params: string[];
};

export type ConsoleDetailTabId = "overview" | "connection" | "monitoring" | "logs" | "backups" | "settings";

export type ConsoleConnectionConfig = {
  /** URI scheme used in the example connection string, for example "postgresql" */
  scheme: string;
  defaultPort: number;
  usernameParam?: string;
  databaseParam?: string;
  /** Example CLI command; {host}, {port}, {username} and {database} are replaced */
  cliTemplate?: string;
};

export type ConsoleServiceDefinition = {
  /** URL segment, for example "postgresql" */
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
  /** Custom tag key that stores the instance name. Instances without the tag show their ID. */
  nameTagKey: string;
  /** Prefix for generated default names */
  namePrefix: string;
  list: { columns: ConsoleListColumn[] };
  create: {
    sections: ConsoleFormSection[];
    fields: Record<string, ConsoleFieldOverride>;
  };
  detail: {
    tabs: ConsoleDetailTabId[];
    /** Result parameters shown in the overview, in order. Other result parameters follow them. */
    overviewParams: string[];
    connection?: ConsoleConnectionConfig;
  };
};
