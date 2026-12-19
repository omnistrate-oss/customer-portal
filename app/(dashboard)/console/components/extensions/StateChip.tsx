"use client";

import { FC } from "react";
import { Box } from "@mui/material";

import { consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { ConsoleStatusTone, STATUS_TONE_COLORS } from "../../utils";

const TONES: Record<string, ConsoleStatusTone> = {
  // Armada job states
  QUEUED: "neutral",
  PENDING: "neutral",
  LEASED: "info",
  RUNNING: "info",
  SUCCEEDED: "positive",
  FAILED: "danger",
  CANCELLED: "warning",
  PREEMPTED: "warning",
  REJECTED: "danger",
  // Slurm job states
  COMPLETED: "positive",
  COMPLETING: "info",
  CONFIGURING: "info",
  SUSPENDED: "warning",
  TIMEOUT: "danger",
  NODE_FAIL: "danger",
  OUT_OF_MEMORY: "danger",
  BOOT_FAIL: "danger",
  DEADLINE: "danger",
  // Slurm node states
  IDLE: "positive",
  ALLOCATED: "info",
  ALLOC: "info",
  MIXED: "info",
  DRAIN: "warning",
  DRAINING: "warning",
  DRAINED: "warning",
  DOWN: "danger",
  FAIL: "danger",
  UNKNOWN: "neutral",
};

/** The tone of a job or node state; Slurm suffixes such as "*" or "+DRAIN" fall back to the base state */
export const getStateTone = (state?: string): ConsoleStatusTone => {
  const key = (state || "").toUpperCase().replace(/[*~#!%$@^-]+$/, "");
  return TONES[key] || TONES[key.split("+")[0]] || "neutral";
};

/** A job or node state, for example SUCCEEDED or idle, as a square chip in its tone */
const StateChip: FC<{ state?: string }> = ({ state }) => {
  const tone = STATUS_TONE_COLORS[getStateTone(state)];
  return (
    <Box
      component="span"
      sx={{
        px: "6px",
        height: "20px",
        display: "inline-flex",
        alignItems: "center",
        borderRadius: consoleShape.radius,
        bgcolor: tone.bg,
        whiteSpace: "nowrap",
      }}
    >
      <Text component="span" size="xsmall" weight="medium" color={tone.text}>
        {state || "Unknown"}
      </Text>
    </Box>
  );
};

export default StateChip;
