"use client";

import { ChangeEvent, FC } from "react";
import { Box } from "@mui/material";
import { useQuery } from "@tanstack/react-query";

import { getPublicIpv4Address } from "src/api/publicAddress";
import { consoleColors, consoleShape } from "src/themeConfig";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { includesOpenToAll, splitSourceRanges } from "../../registry/networkAccess";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { ConsoleButton } from "../ui/ConsoleUI";

/** The viewer's public IPv4 address, or "" while it loads or when it cannot be found */
const useCurrentAddress = (enabled: boolean) =>
  useQuery({
    queryKey: ["console-public-ipv4-address"],
    queryFn: getPublicIpv4Address,
    enabled,
    staleTime: Infinity,
  }).data || "";

type SourceRangesFieldProps = {
  name: string;
  inputId: string;
  labelId: string;
  value: string;
  /** "true" when the viewer confirmed that 0.0.0.0/0 may connect */
  openToAllConfirmed: boolean;
  error?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  onOpenToAllConfirmedChange: (confirmed: boolean) => void;
  onBlur?: () => void;
};

/**
 * Comma-separated IPv4 CIDR ranges for public access. It suggests the browser's public address as
 * a /32, explains that a VPN or proxy changes that address, and asks for an explicit confirmation
 * before it accepts 0.0.0.0/0.
 */
const SourceRangesField: FC<SourceRangesFieldProps> = ({
  name,
  inputId,
  labelId,
  value,
  openToAllConfirmed,
  error,
  disabled,
  onChange,
  onOpenToAllConfirmedChange,
  onBlur,
}) => {
  const currentAddress = useCurrentAddress(!disabled);
  const currentRange = currentAddress ? `${currentAddress}/32` : "";
  const ranges = splitSourceRanges(value);
  const hasCurrentRange = !!currentRange && ranges.includes(currentRange);
  const isOpenToAll = includesOpenToAll(value);

  return (
    <Box>
      <TextField
        id={inputId}
        name={name}
        value={value}
        disabled={disabled}
        placeholder={currentRange || "203.0.113.0/24,198.51.100.7/32"}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        error={!!error}
        fullWidth
        inputProps={{ "aria-labelledby": labelId, spellCheck: false, autoComplete: "off" }}
        sx={consoleInputSx}
      />
      {!!currentRange && !disabled && (
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          This browser reaches the internet from {currentAddress}. If you use a VPN, a proxy such as Cloudflare WARP, or
          iCloud Private Relay, that is the address of the VPN or proxy, and your applications may connect from a
          different one. Add the addresses your applications connect from.
        </Text>
      )}
      {!!currentRange && !hasCurrentRange && !disabled && (
        <Box sx={{ mt: "8px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <ConsoleButton
            tone="secondary"
            onClick={() => onChange(ranges.length ? `${ranges.join(",")},${currentRange}` : currentRange)}
            data-testid={`console-field-${name}-add-current`}
          >
            Add {currentRange}
          </ConsoleButton>
        </Box>
      )}
      {!!isOpenToAll && (
        <Box
          sx={{
            mt: "12px",
            padding: "12px 16px",
            borderRadius: consoleShape.radius,
            backgroundColor: consoleColors.warningBg,
          }}
          data-testid={`console-field-${name}-open-warning`}
        >
          <Text size="small" weight="regular" color={consoleColors.warningText}>
            0.0.0.0/0 lets every IPv4 address on the internet reach the endpoints. Only the password and TLS then
            protect the deployment. List the source addresses of your applications instead if you can.
          </Text>
          <Box
            component="label"
            sx={{ mt: "8px", display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}
          >
            <Box
              component="input"
              type="checkbox"
              checked={openToAllConfirmed}
              disabled={disabled}
              onChange={(event: ChangeEvent<HTMLInputElement>) => onOpenToAllConfirmedChange(event.target.checked)}
              data-testid={`console-field-${name}-open-confirm`}
            />
            <Text component="span" size="small" weight="semibold" color={consoleColors.warningText}>
              I confirm that every IPv4 address may connect
            </Text>
          </Box>
        </Box>
      )}
    </Box>
  );
};

export default SourceRangesField;
