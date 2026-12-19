import type { ServiceDashboard } from "../types";

import { resourcesSection, volumesSection } from "./containerSections";

/**
 * Slurm Clusters (Soperator) Monitoring tab. Until the plan's Slurm series are verified, it shows
 * the CPU, memory and volume use of the instance's containers from the kubelet.
 */
const slurmDashboard: ServiceDashboard = {
  slug: "slurm",
  sections: [resourcesSection(), volumesSection()],
};

export default slurmDashboard;
