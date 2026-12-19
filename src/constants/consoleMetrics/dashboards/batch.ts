import type { ServiceDashboard } from "../types";

import { resourcesSection, volumesSection } from "./containerSections";

/**
 * Batch Scheduling (Armada) Monitoring tab. Until the plan's Armada series are verified, it shows
 * the CPU, memory and volume use of the instance's containers from the kubelet.
 */
const batchDashboard: ServiceDashboard = {
  slug: "batch",
  sections: [resourcesSection(), volumesSection()],
};

export default batchDashboard;
