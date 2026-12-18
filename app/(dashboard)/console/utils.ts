import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { ServiceOffering } from "src/types/serviceOffering";
import { getResultParams as getInstanceResultParams } from "src/utils/instance";

import { ConsoleServiceDefinition } from "./registry/types";

/** The cloud provider whose offerings the console lists. The NMC² services run on AWS. */
export const CONSOLE_CLOUD_PROVIDER = "aws";

/** Local storage key for the last selected region. It holds a region name only. */
export const CONSOLE_REGION_STORAGE_KEY = "console-selected-region";

type RegionMetadata = { flag: string; location: string };

// Display order and location of the AWS regions. Regions that an offering lists but
// this map does not know still appear, after the known ones, without a flag.
export const REGION_METADATA: Record<string, RegionMetadata> = {
  "us-east-1": { flag: "🇺🇸", location: "N. Virginia, United States" },
  "us-east-2": { flag: "🇺🇸", location: "Ohio, United States" },
  "us-west-1": { flag: "🇺🇸", location: "N. California, United States" },
  "us-west-2": { flag: "🇺🇸", location: "Oregon, United States" },
  "ca-central-1": { flag: "🇨🇦", location: "Central, Canada" },
  "eu-west-1": { flag: "🇮🇪", location: "Ireland" },
  "eu-west-2": { flag: "🇬🇧", location: "London, United Kingdom" },
  "eu-central-1": { flag: "🇩🇪", location: "Frankfurt, Germany" },
  "eu-north-1": { flag: "🇸🇪", location: "Stockholm, Sweden" },
  "ap-southeast-1": { flag: "🇸🇬", location: "Singapore" },
  "ap-northeast-1": { flag: "🇯🇵", location: "Tokyo, Japan" },
};

const KNOWN_REGION_ORDER = Object.keys(REGION_METADATA);

export const sortRegions = (regions: string[]): string[] =>
  [...new Set(regions)].sort((a, b) => {
    const indexA = KNOWN_REGION_ORDER.indexOf(a);
    const indexB = KNOWN_REGION_ORDER.indexOf(b);
    if (indexA === -1 && indexB === -1) return a.localeCompare(b);
    if (indexA === -1) return 1;
    if (indexB === -1) return -1;
    return indexA - indexB;
  });

/** The regions in which an offering runs on the console's cloud provider */
export const getOfferingRegions = (offering: ServiceOffering): string[] => offering.awsRegions || [];

export const isConsoleOffering = (offering: ServiceOffering): boolean =>
  Boolean(offering.cloudProviders?.includes(CONSOLE_CLOUD_PROVIDER) || getOfferingRegions(offering).length);

export const offeringMatchesService = (offering: ServiceOffering, service: ConsoleServiceDefinition): boolean => {
  if (!isConsoleOffering(offering)) return false;
  const { serviceIds, serviceNamePattern } = service.match;
  if (serviceIds?.length) return serviceIds.includes(offering.serviceId);
  if (serviceNamePattern) return serviceNamePattern.test(offering.serviceName);
  return false;
};

/**
 * Result parameters of an instance. The backend can return empty result parameters while an
 * instance deploys; the launch input parameters stand in for them then, as elsewhere in the portal.
 */
// An output that was never resolved reads as its literal reference, for example "$tasks.x.y"
const isUnresolved = (value: unknown) => typeof value === "string" && value.startsWith("$");

/**
 * The instance outputs, with unresolved outputs replaced by the input parameter of the same key
 * or left out when there is none. A restored instance reports unresolved outputs until its next
 * modify (deployment modes contract clarification 7).
 */
export const getResultParams = (instance?: ResourceInstance): Record<string, unknown> => {
  const params = getInstanceResultParams(instance);
  const inputs = (instance?.launch_input_params || {}) as Record<string, unknown>;
  Object.keys(params).forEach((key) => {
    if (!isUnresolved(params[key])) return;
    if (inputs[key] !== undefined && inputs[key] !== null && !isUnresolved(inputs[key])) params[key] = inputs[key];
    else delete params[key];
  });
  return params;
};

export const getInstanceName = (instance: ResourceInstance | undefined, service: ConsoleServiceDefinition): string =>
  instance?.customTags?.find((tag) => tag.key === service.nameTagKey)?.value || instance?.id || "";

export type ConsoleStatusTone = "positive" | "warning" | "danger" | "neutral" | "info";

const STATUS_LABELS: Record<string, { label: string; tone: ConsoleStatusTone }> = {
  RUNNING: { label: "Running", tone: "positive" },
  READY: { label: "Running", tone: "positive" },
  DEPLOYING: { label: "Provisioning", tone: "info" },
  PENDING: { label: "Provisioning", tone: "info" },
  PENDING_DEPENDENCY: { label: "Provisioning", tone: "info" },
  UPDATING: { label: "Updating", tone: "info" },
  RESTARTING: { label: "Restarting", tone: "info" },
  STARTING: { label: "Starting", tone: "info" },
  STOPPING: { label: "Stopping", tone: "warning" },
  STOPPED: { label: "Stopped", tone: "neutral" },
  DELETING: { label: "Deleting", tone: "warning" },
  FAILED: { label: "Error", tone: "danger" },
  UNKNOWN: { label: "Unknown", tone: "neutral" },
};

export const getConsoleStatus = (status?: string): { label: string; tone: ConsoleStatusTone } => {
  if (!status) return STATUS_LABELS.UNKNOWN;
  return (
    STATUS_LABELS[status] || {
      label: status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " "),
      tone: "neutral",
    }
  );
};

export const STATUS_TONE_COLORS: Record<ConsoleStatusTone, { bg: string; text: string }> = {
  positive: { bg: consoleColors.positiveBg, text: consoleColors.positiveText },
  warning: { bg: consoleColors.warningBg, text: consoleColors.warningText },
  danger: { bg: consoleColors.dangerBg, text: consoleColors.dangerText },
  neutral: { bg: consoleColors.neutralBg, text: consoleColors.neutralText },
  info: { bg: consoleColors.infoBg, text: consoleColors.infoText },
};

/** Renders a date the way the console does in lists, for example "14 hr. ago". */
export const formatRelativeTime = (isoDate?: string, now: number = Date.now()): string => {
  if (!isoDate) return "-";
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return "-";
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min. ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr. ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(time).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
};

export const formatDateTime = (isoDate?: string): string => {
  if (!isoDate) return "-";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const ADJECTIVES = ["amber", "azure", "coral", "indigo", "jade", "maple", "onyx", "silver", "teal", "violet"];
const NOUNS = ["falcon", "heron", "lynx", "otter", "panda", "raven", "tiger", "whale", "wolf", "yak"];

/** Generates a default instance name such as "postgresql-teal-otter-4". */
export const generateInstanceName = (prefix: string): string => {
  const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];
  return `${prefix}-${pick(ADJECTIVES)}-${pick(NOUNS)}-${Math.floor(Math.random() * 9) + 1}`;
};

/**
 * The deployment mode of an instance: the deploymentMode result parameter, or for instances
 * created before the plan had it, the service's legacy mapping. Undefined when unknown.
 */
export const getDeploymentMode = (service: ConsoleServiceDefinition, params: Record<string, unknown>) => {
  const config = service.detail.deploymentModes;
  if (!config) return undefined;
  const value = params[config.param];
  if (typeof value === "string" && value && !isUnresolved(value)) return value;
  return config.legacyMode(params);
};
