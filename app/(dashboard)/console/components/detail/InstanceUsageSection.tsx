"use client";

import { FC } from "react";
import Link from "next/link";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { getConsoleBillingRoute } from "src/utils/routes";
import { Text } from "components/Typography/Typography";

import { ConsoleServiceDefinition } from "../../registry/types";
import { getDeploymentMode, getResultParams } from "../../utils";

import { PropertyList, PropertyRow } from "./ConsoleDetailParts";

const PRESET_PATTERN = /(\d+)vcpu-(\d+)gb/i;

type InstanceUsageSectionProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  subscriptionId?: string;
};

/**
 * The resources that Omnistrate meters for this instance: the vCPUs and memory of its database
 * VMs and its provisioned volumes. Omnistrate reports usage and cost per service plan only, so
 * the section shows no cost and links to the service's total on the Billing page.
 */
const InstanceUsageSection: FC<InstanceUsageSectionProps> = ({ service, instance, subscriptionId }) => {
  const billing = service.detail.billing;
  if (!billing) return null;

  const params = getResultParams(instance);
  const preset = String(params[billing.nodePoolParam] ?? "").match(PRESET_PATTERN);
  const storageGiB = Number(params[billing.storageParam]);
  const vmCount = billing.vmCount(getDeploymentMode(service, params), params);
  const isStopped = instance.status === "STOPPED";
  const runningVms = isStopped ? 0 : vmCount;
  const vcpus = preset ? Number(preset[1]) : undefined;
  const memoryGiB = preset ? Number(preset[2]) : undefined;

  const rows: PropertyRow[] = [
    {
      label: "Database VMs",
      value: preset
        ? `${runningVms} × ${vcpus} vCPUs, ${memoryGiB} GiB memory${isStopped ? " (stopped)" : ""}`
        : `${runningVms}${isStopped ? " (stopped)" : ""}`,
    },
    { label: "vCPU", value: vcpus === undefined ? "-" : `${runningVms * vcpus} vCPUs` },
    { label: "Memory", value: memoryGiB === undefined ? "-" : `${runningVms * memoryGiB} GiB` },
    {
      label: "Storage",
      value: Number.isFinite(storageGiB) ? `${vmCount * storageGiB} GiB (${vmCount} × ${storageGiB} GiB)` : "-",
    },
  ];

  return (
    <Box data-testid="console-overview-usage">
      <PropertyList title="Metered resources" rows={rows} />
      <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "-20px", mb: "32px" }}>
        You are billed for the vCPU-hours and memory GiB-hours of these VMs while the instance runs, and for the storage
        at all times, also while it is stopped. Omnistrate reports usage and cost per service, not per instance.{" "}
        <Link href={getConsoleBillingRoute(undefined, subscriptionId)}>
          <Text component="span" size="small" weight="regular" color={consoleColors.link}>
            View this month&apos;s usage and cost of {service.navLabel}
          </Text>
        </Link>
      </Text>
    </Box>
  );
};

export default InstanceUsageSection;
