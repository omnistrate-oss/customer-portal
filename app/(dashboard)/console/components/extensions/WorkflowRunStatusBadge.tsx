"use client";

import { FC } from "react";
import { Box } from "@mui/material";

import { consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { STATUS_TONE_COLORS } from "../../utils";

import { WorkflowRunStatus } from "./workflowRuns";

const RUN_STATUS: Record<WorkflowRunStatus, { label: string; tone: keyof typeof STATUS_TONE_COLORS }> = {
  PENDING: { label: "Pending", tone: "neutral" },
  RUNNING: { label: "Running", tone: "info" },
  SUCCEEDED: { label: "Succeeded", tone: "positive" },
  FAILED: { label: "Failed", tone: "danger" },
};

/** Status of one custom workflow run */
const WorkflowRunStatusBadge: FC<{ status: WorkflowRunStatus }> = ({ status }) => {
  const { label, tone } = RUN_STATUS[status] || RUN_STATUS.PENDING;
  return (
    <Box
      component="span"
      sx={{
        px: "6px",
        height: "20px",
        display: "inline-flex",
        alignItems: "center",
        borderRadius: consoleShape.radius,
        bgcolor: STATUS_TONE_COLORS[tone].bg,
      }}
    >
      <Text component="span" size="small" weight="regular" color={STATUS_TONE_COLORS[tone].text}>
        {label}
      </Text>
    </Box>
  );
};

export default WorkflowRunStatusBadge;
