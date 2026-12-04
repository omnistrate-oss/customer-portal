import { ConsoleFieldOverride, ConsoleServiceDefinition } from "./types";

/**
 * Private or public network access, shared by every service whose plan follows the networking
 * design of omnistrate/nebius-poc#46. A service turns it on with `networkAccess: true`; the plan
 * then needs two API parameters:
 * - networkAccess: "private" (the default) or "public", fixed at creation;
 * - allowedSourceRanges: comma-separated IPv4 CIDR ranges that may connect in public mode,
 *   modifiable after creation.
 * The plan must also report networkAccess as a result parameter, which the overview and the
 * Connection tab read instead of the endpoints' networking type.
 */

export const NETWORK_ACCESS_PARAM = "networkAccess";
export const ALLOWED_SOURCE_RANGES_PARAM = "allowedSourceRanges";

/** The range that admits every IPv4 address. The form asks for a confirmation before it accepts it. */
export const OPEN_TO_ALL_RANGE = "0.0.0.0/0";

/** The plans accept at most this many ranges (the parameter regex of omnistrate/nebius-poc#46). */
export const MAX_SOURCE_RANGES = 20;

const OCTET = "(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])";
const CIDR_PATTERN = new RegExp(`^(${OCTET}\\.){3}${OCTET}/(3[0-2]|[12]?[0-9])$`);

export const isPublicAccess = (values: Record<string, string>) => values[NETWORK_ACCESS_PARAM] === "public";

export const splitSourceRanges = (value: string) =>
  value
    .split(",")
    .map((range) => range.trim())
    .filter(Boolean);

export const includesOpenToAll = (value: string | undefined) =>
  !!value && splitSourceRanges(value).includes(OPEN_TO_ALL_RANGE);

/**
 * Checks a comma-separated list of IPv4 CIDR ranges the way the plans' regex does: 1 to 20
 * ranges, no spaces, no leading zeros and a prefix length from 0 to 32. An empty value passes,
 * because requiredWhen decides whether one is needed.
 */
export const validateSourceRanges = (value: string): string | undefined => {
  if (!value) return undefined;
  if (/\s/.test(value)) return "Separate the ranges with commas and no spaces";
  const ranges = value.split(",");
  if (ranges.some((range) => !range)) return "Remove the empty entry between the commas";
  const invalid = ranges.find((range) => !CIDR_PATTERN.test(range));
  if (invalid) {
    return `${invalid} is not an IPv4 CIDR range. Use the form 203.0.113.0/24 or 198.51.100.7/32, without leading zeros.`;
  }
  if (ranges.length > MAX_SOURCE_RANGES) return `Enter at most ${MAX_SOURCE_RANGES} ranges`;
  return undefined;
};

export const NETWORK_ACCESS_FIELD: ConsoleFieldOverride = {
  label: "Network access",
  widget: "cards",
  options: ["private", "public"],
  optionLabels: { private: "Private", public: "Public" },
  optionCards: {
    private: {
      title: "Private",
      lines: ["Private addresses inside the deployment's network", "Only workloads in that network can connect"],
    },
    public: {
      title: "Public",
      lines: ["Public IPv4 load balancers", "Only the allowed source ranges can connect"],
    },
  },
  // The mode is fixed at creation; settings show it read-only
  transitions: { private: ["private"], public: ["public"] },
  description:
    "Private endpoints have private addresses in the network that runs the cluster, and only workloads in that network can connect. Public endpoints accept connections from the allowed source ranges only. Network access cannot change after creation, and every connection uses TLS.",
};

export const ALLOWED_SOURCE_RANGES_FIELD: ConsoleFieldOverride = {
  label: "Allowed source ranges",
  widget: "sourceRanges",
  visibleWhen: isPublicAccess,
  requiredWhen: isPublicAccess,
  validate: validateSourceRanges,
  // The plan reads an empty value as no ranges, and Omnistrate does not fill in omitted inputs
  sendEmpty: true,
  description:
    "Comma-separated IPv4 CIDR ranges that may connect, for example 203.0.113.0/24,198.51.100.7/32. Public access needs at least one range. Clients behind a NAT pool or VPN must enter the whole egress range of that pool or VPN, because they can leave through any of its addresses. You can change the ranges after creation, and a change takes effect within about two minutes without a new address.",
};

/**
 * Adds network access to a service definition that sets `networkAccess: true`: a Network section
 * in the create form with both fields, the allowed source ranges in the overview, and the result
 * parameter that states the mode. Entries that the definition already has are kept.
 */
export const withNetworkAccess = (service: ConsoleServiceDefinition): ConsoleServiceDefinition => {
  if (!service.networkAccess) return service;
  const networkParams = [NETWORK_ACCESS_PARAM, ALLOWED_SOURCE_RANGES_PARAM];
  const hasSection = service.create.sections.some((section) =>
    section.params.some((param) => networkParams.includes(param))
  );
  // The Network section follows the Resources section, or comes last when there is none
  const resourcesIndex = service.create.sections.findIndex((section) => section.title === "Resources");
  const insertAt = resourcesIndex === -1 ? service.create.sections.length : resourcesIndex + 1;
  const sections = hasSection
    ? service.create.sections
    : [
        ...service.create.sections.slice(0, insertAt),
        { title: "Network", params: networkParams },
        ...service.create.sections.slice(insertAt),
      ];
  return {
    ...service,
    create: {
      ...service.create,
      sections,
      fields: {
        [NETWORK_ACCESS_PARAM]: NETWORK_ACCESS_FIELD,
        [ALLOWED_SOURCE_RANGES_PARAM]: ALLOWED_SOURCE_RANGES_FIELD,
        ...service.create.fields,
      },
    },
    detail: {
      ...service.detail,
      overviewParams: service.detail.overviewParams.includes(ALLOWED_SOURCE_RANGES_PARAM)
        ? service.detail.overviewParams
        : [...service.detail.overviewParams, ALLOWED_SOURCE_RANGES_PARAM],
      networkAccessParam: service.detail.networkAccessParam || NETWORK_ACCESS_PARAM,
    },
  };
};
