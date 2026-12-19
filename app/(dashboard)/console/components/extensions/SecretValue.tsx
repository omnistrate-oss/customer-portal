"use client";

import { FC } from "react";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { IconButton, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import CopyButton from "components/Button/CopyButton";
import { Text } from "components/Typography/Typography";

/** Fixed-width mask, so the length of the password does not show */
export const SECRET_MASK = "••••••••••••";

type SecretValueProps = {
  /** The secret, or an empty value when the instance does not report it */
  value: string;
  revealed: boolean;
  onToggle: () => void;
  /** Names the secret for the copy button's tooltip, for example "password" */
  label: string;
  testId?: string;
};

/**
 * A password shown masked, with a button that reveals or hides it and a button that copies the
 * real value without revealing it. The value stays in component state only: it is never logged,
 * stored or put in a URL.
 */
const SecretValue: FC<SecretValueProps> = ({ value, revealed, onToggle, label, testId }) => {
  if (!value) {
    return (
      <Text size="small" weight="regular" color={consoleColors.textSecondary} data-testid={testId}>
        Not available
      </Text>
    );
  }
  return (
    <Stack direction="row" alignItems="center" gap="2px" sx={{ minWidth: 0 }} data-testid={testId}>
      <Text
        size="small"
        weight="regular"
        color={consoleColors.textPrimary}
        sx={{ fontFamily: "monospace", wordBreak: "break-all" }}
      >
        {revealed ? value : SECRET_MASK}
      </Text>
      <IconButton
        aria-label={revealed ? "Hide password" : "Show password"}
        aria-pressed={revealed}
        onClick={onToggle}
        sx={{ padding: "2px", color: consoleColors.textHint }}
      >
        {revealed ? (
          <VisibilityOffOutlinedIcon sx={{ width: "16px", height: "16px" }} />
        ) : (
          <VisibilityOutlinedIcon sx={{ width: "16px", height: "16px" }} />
        )}
      </IconButton>
      <CopyButton
        text={value}
        defaultTooltipText={`Copy ${label}`}
        iconButtonProps={{ padding: "2px" }}
        iconProps={{ color: consoleColors.textHint }}
        iconStyle={{ width: "13px", height: "13px" }}
      />
    </Stack>
  );
};

export default SecretValue;
