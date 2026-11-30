"use client";

import { FC, useState } from "react";
import { Stack } from "@mui/material";

import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import InformationDialogTopCenter from "components/Dialog/InformationDialogTopCenter";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleServiceDefinition } from "../../registry/types";
import { getDeploymentMode, getInstanceName, getResultParams } from "../../utils";
import { ConsoleFieldLabel } from "../create/ConsoleParamField";
import { isRunActive } from "../extensions/workflowRuns";
import { consoleSelectSx } from "../ui/consoleInputStyles";
import { ConsoleButton } from "../ui/ConsoleUI";

import { getMembers } from "./DbInstancesSection";

const MOST_UP_TO_DATE = "__most_up_to_date__";

/**
 * Switchover button for the instance header. It runs the switchover custom workflow, which
 * promotes a standby to primary. It appears when the instance offers the workflow and is
 * disabled with a reason outside HA deployment modes.
 */
const SwitchoverAction: FC<{ service: ConsoleServiceDefinition; instance: ResourceInstance }> = ({
  service,
  instance,
}) => {
  const snackbar = useSnackbar();
  const switchover = useCustomWorkflow(instance, service.detail.workflows?.switchover);
  const members = useCustomWorkflow(instance, service.detail.workflows?.describeMembers);
  const permission = useInstancePermission(switchover.subscription, "Update");
  const [isOpen, setIsOpen] = useState(false);
  const [target, setTarget] = useState(MOST_UP_TO_DATE);

  if (!switchover.operation) return null;

  const mode = getDeploymentMode(service, getResultParams(instance));
  const isHa = !!mode && !!service.detail.deploymentModes?.haModes.includes(mode);
  const inProgress = switchover.isAwaiting || (!!switchover.runs[0] && isRunActive(switchover.runs[0]));
  const disabledReason = !isHa
    ? "Switchover needs an HA deployment mode"
    : !permission.allowed
      ? permission.reason
      : instance.status !== "RUNNING"
        ? `The ${service.entity.singular} must be running to switch over`
        : inProgress
          ? "A switchover is already in progress"
          : "";
  const candidates = getMembers(members.runs.find((run) => run.status === "SUCCEEDED")).filter(
    (member) => member.role && member.role !== "writer"
  );

  return (
    <>
      <ConsoleButton
        tone="secondary"
        onClick={() => setIsOpen(true)}
        disabled={!!disabledReason}
        disabledMessage={disabledReason}
        data-testid="console-switchover-button"
      >
        Switchover
      </ConsoleButton>
      <InformationDialogTopCenter open={isOpen} handleClose={() => setIsOpen(false)} maxWidth="520px">
        <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
          Switch over {getInstanceName(instance, service)}?
        </Text>
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px", mb: "16px" }}>
          A standby becomes the new primary and the current primary becomes a standby. Connections to the writer
          endpoint drop for a few seconds while the roles change.
        </Text>
        <ConsoleFieldLabel id="switchover-target-label">New primary</ConsoleFieldLabel>
        <Select
          value={target}
          onChange={(event) => setTarget(String(event.target.value))}
          inputProps={{ "aria-labelledby": "switchover-target-label" }}
          sx={consoleSelectSx}
        >
          <MenuItem value={MOST_UP_TO_DATE}>The most up-to-date standby</MenuItem>
          {candidates.map((member) => (
            <MenuItem key={member.name} value={member.name}>
              {member.name}
            </MenuItem>
          ))}
        </Select>
        {!candidates.length && (
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px" }}>
            Refresh the DB instances on the Overview tab to choose a specific standby.
          </Text>
        )}
        <Stack direction="row" justifyContent="flex-end" gap="8px" sx={{ mt: "20px" }}>
          <ConsoleButton tone="secondary" onClick={() => setIsOpen(false)}>
            Cancel
          </ConsoleButton>
          <ConsoleButton
            disabled={switchover.isPending}
            isLoading={switchover.isPending}
            onClick={async () => {
              // The workflow treats an empty target as the most up-to-date standby
              const started = await switchover.execute({ targetMember: target === MOST_UP_TO_DATE ? "" : target });
              if (started) {
                snackbar.showSuccess("Switchover started. It usually takes under a minute.");
                setIsOpen(false);
              }
            }}
            data-testid="console-switchover-confirm"
          >
            Switch over
          </ConsoleButton>
        </Stack>
      </InformationDialogTopCenter>
    </>
  );
};

export default SwitchoverAction;
