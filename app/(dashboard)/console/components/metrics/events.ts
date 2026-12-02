import type { MetricEvent, MetricEventKind, MetricMember } from "src/constants/consoleMetrics/types";

export const EVENT_KIND_LABELS: Record<MetricEventKind, string> = {
  create: "Create",
  modify: "Modify",
  upgrade: "Version update",
  stop: "Stop",
  start: "Start",
  restart: "Restart",
  failover: "Failover",
  switchover: "Switchover",
  backup: "Backup",
  restore: "Restore",
};

/** Backups happen often, so their markers are a short tick instead of a line across the chart */
export const isMinorEvent = (event: MetricEvent) => event.kind === "backup";

const SWITCHOVER_WINDOW_SECONDS = 120;

/**
 * Adds a failover marker for each change of the writer that no switchover run explains. A
 * switchover run that started within two minutes before the change accounts for it.
 */
export const withWriterChanges = (events: MetricEvent[], members: MetricMember[]): MetricEvent[] => {
  const switchovers = events.filter((event) => event.kind === "switchover").map((event) => event.time);
  const failovers: MetricEvent[] = members.flatMap((member) =>
    member.becameWriterAt
      .filter((time) => !switchovers.some((start) => time >= start - 30 && time - start <= SWITCHOVER_WINDOW_SECONDS))
      .map((time) => ({ time, kind: "failover" as const, label: `${member.name} became the writer` }))
  );
  return [...events, ...failovers].sort((a, b) => a.time - b.time);
};
