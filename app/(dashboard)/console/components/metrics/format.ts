import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

import type { MetricUnit } from "src/constants/consoleMetrics/types";

dayjs.extend(utc);

/** Times show in the browser's time zone or in UTC, as the viewer chooses on the dashboard */
export type TimeZoneMode = "local" | "utc";

const at = (unixSeconds: number, zone: TimeZoneMode) =>
  zone === "utc" ? dayjs.unix(unixSeconds).utc() : dayjs.unix(unixSeconds);

/** "UTC", or the browser zone's short name and offset, such as "PST, UTC-08:00" */
export const zoneLabel = (zone: TimeZoneMode): string => {
  if (zone === "utc") return "UTC";
  const offset = `UTC${dayjs().format("Z")}`;
  try {
    const name = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value;
    return name && name !== offset ? `${name}, ${offset}` : offset;
  } catch {
    return offset;
  }
};

const trim = (value: number, digits = 3): string => {
  if (value === 0) return "0";
  const rounded = Number(value.toPrecision(digits));
  return rounded.toLocaleString("en-US", { maximumFractionDigits: 3 });
};

const scaled = (value: number, base: number, prefixes: string[], suffix: string): string => {
  let index = 0;
  let scaledValue = Math.abs(value);
  while (scaledValue >= base && index < prefixes.length - 1) {
    scaledValue /= base;
    index += 1;
  }
  return `${value < 0 ? "-" : ""}${trim(scaledValue)} ${prefixes[index]}${suffix}`.trim();
};

const BYTE_PREFIXES = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
const COUNT_PREFIXES = ["", "K", "M", "B", "T"];

const formatDuration = (seconds: number): string => {
  const abs = Math.abs(seconds);
  if (abs === 0) return "0 s";
  if (abs < 0.001) return `${trim(seconds * 1e6)} µs`;
  if (abs < 1) return `${trim(seconds * 1000)} ms`;
  if (abs < 60) return `${trim(seconds)} s`;
  if (abs < 3600) return `${trim(seconds / 60)} min`;
  if (abs < 86400) return `${trim(seconds / 3600)} h`;
  return `${trim(seconds / 86400)} d`;
};

/** "12 min ago" for a Unix time in seconds */
export const formatAge = (unixSeconds: number): string => {
  const age = Date.now() / 1000 - unixSeconds;
  if (age < 0) return "just now";
  return `${formatDuration(Math.round(age))} ago`;
};

/** Formats a value in its unit with a sensible prefix, for example 1.25 GiB, 340 ops/s or 12 ms */
export const formatValue = (value: number | null | undefined, unit: MetricUnit): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return "No data";
  switch (unit) {
    case "bytes":
      return scaled(value, 1024, BYTE_PREFIXES, "");
    case "bytesPerSecond":
      return `${scaled(value, 1024, BYTE_PREFIXES, "")}/s`;
    case "opsPerSecond":
      return `${scaled(value, 1000, COUNT_PREFIXES, "")} ops/s`.replace("  ", " ");
    case "seconds":
      return formatDuration(value);
    case "milliseconds":
      return formatDuration(value / 1000);
    case "percent":
      return `${trim(value)}%`;
    case "ratio":
      return `${trim(value * 100)}%`;
    case "timestamp":
      return formatAge(value);
    case "count":
    default:
      return scaled(value, 1000, COUNT_PREFIXES, "");
  }
};

/** A shorter form for axis ticks */
export const formatTick = (value: number, unit: MetricUnit): string => {
  if (unit === "opsPerSecond") return scaled(value, 1000, COUNT_PREFIXES, "");
  if (unit === "timestamp") return formatDuration(value);
  return formatValue(value, unit);
};

export const formatTime = (unixSeconds: number, withDate: boolean, zone: TimeZoneMode): string =>
  `${at(unixSeconds, zone).format(withDate ? "MMM D, HH:mm:ss" : "HH:mm:ss")}${zone === "utc" ? " UTC" : ""}`;

/** Round tick values from 0 or min up to a round value at or above max */
export const niceTicks = (min: number, max: number, count = 4): number[] => {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (max === min) {
    if (max === 0) return [0, 1];
    return max > 0 ? niceTicks(0, max, count) : niceTicks(min, 0, count);
  }
  const range = max - min;
  const rough = range / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const residual = rough / magnitude;
  const step = (residual > 5 ? 10 : residual > 2 ? 5 : residual > 1 ? 2 : 1) * magnitude;
  const first = Math.floor(min / step) * step;
  const last = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let tick = first; tick <= last + step / 2; tick += step) ticks.push(Number(tick.toPrecision(12)));
  return ticks;
};

/** Round ticks in the unit's own prefix steps, so byte axes read 256 MiB and 512 MiB instead of 268 MB */
export const unitTicks = (min: number, max: number, unit: MetricUnit, count = 4): number[] => {
  if (unit !== "bytes" && unit !== "bytesPerSecond") return niceTicks(min, max, count);
  let scale = 1;
  while (Math.max(Math.abs(min), Math.abs(max)) / scale >= 1024) scale *= 1024;
  return niceTicks(min / scale, max / scale, count).map((tick) => tick * scale);
};

const TIME_STEPS = [15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800];

/** Time ticks at round intervals, roughly one per 110 px */
export const timeTicks = (
  start: number,
  end: number,
  width: number,
  zone: TimeZoneMode
): { ticks: number[]; withDate: boolean } => {
  const wanted = Math.max(2, Math.floor(width / 110));
  const interval = TIME_STEPS.find((step) => (end - start) / step <= wanted) || TIME_STEPS[TIME_STEPS.length - 1];
  // Ticks fall on round times of the chosen zone
  const offset = zone === "utc" ? 0 : new Date().getTimezoneOffset() * 60;
  const first = Math.ceil((start - offset) / interval) * interval + offset;
  const ticks: number[] = [];
  for (let tick = first; tick <= end; tick += interval) ticks.push(tick);
  return { ticks, withDate: interval >= 86400 };
};

export const formatTimeTick = (
  unixSeconds: number,
  withDate: boolean,
  rangeSeconds: number,
  zone: TimeZoneMode
): string => {
  const time = at(unixSeconds, zone);
  if (withDate) return time.format("MMM D");
  if (rangeSeconds > 86400 && time.hour() === 0 && time.minute() === 0) return time.format("MMM D");
  return time.format("HH:mm");
};
