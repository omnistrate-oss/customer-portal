"use client";

import { useRef, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import { Accordion, AccordionDetails, AccordionSummary, Box, Stack } from "@mui/material";

import { $api } from "src/api/query";
import Button from "src/components/Button/Button";
import CardWithTitle from "src/components/Card/CardWithTitle";
import CircularProgress from "src/components/CircularProgress/CircularProgress";
import FieldLabel from "src/components/FormElements/FieldLabel/FieldLabel";
import FieldDescription from "src/components/FormElementsv2/FieldDescription/FieldDescription";
import TextField from "src/components/FormElementsv2/TextField/TextField";
import StatusChip from "src/components/StatusChip/StatusChip";
import Tooltip from "src/components/Tooltip/Tooltip";
import { Text } from "src/components/Typography/Typography";
import { getAccountConfigStatusStylesAndLabel } from "src/constants/statusChipStyles/accountConfig";
import { cloudAccountsTestIds } from "src/constants/testIds/cloud-accounts";
import useSnackbar from "src/hooks/useSnackbar";
import { colors } from "src/themeConfig";
import { Subscription } from "src/types/subscription";
import { getEnumFromUserRoleString, roleEnum } from "src/utils/isAllowedByRBAC";
import { getPollingInterval } from "src/utils/polling";

import { NEBIUS_BINDINGS_ROLE_MESSAGE, NEBIUS_STATUS_POLL_MAX_DURATION_MS } from "../../constants";

type NebiusBinding = {
  projectID: string;
  serviceAccountID: string;
  publicKeyID: string;
  privateKeyPEM: string;
  ownsArtifactBucket?: boolean;
  // Result fields (read-only)
  status?: string;
  statusMessage?: string;
  region?: string;
  keyState?: string;
  keyFingerprint?: string;
};

export type NebiusBindingInput = Pick<
  NebiusBinding,
  "projectID" | "serviceAccountID" | "publicKeyID" | "privateKeyPEM"
>;

export type NebiusBindingsStepProps = {
  accountConfigId?: string;
  nebiusTenantId?: string;
  subscription?: Subscription;
  onBindingsSaved?: () => void;
  /** Set while the account doesn't exist yet: the first save creates it with these bindings. */
  onCreateAccount?: (bindings: NebiusBindingInput[]) => Promise<unknown>;
};

type BindingEdits = Partial<NebiusBindingInput>;
type BindingIdentity = Pick<NebiusBinding, "projectID" | "serviceAccountID" | "publicKeyID">;

// Same height as the buttons in the summary card.
const BUTTON_SX = { height: "40px" };

const SETTLED_BINDING_STATUSES = ["READY", "FAILED"];

const bindingKey = ({ projectID, serviceAccountID, publicKeyID }: BindingIdentity) =>
  JSON.stringify([projectID, serviceAccountID, publicKeyID]);

const bindingSetKey = (bindings: BindingIdentity[]) => bindings.map(bindingKey).sort().join("\n");

const DisabledReason = ({ reason, children }: { reason?: string; children: React.ReactElement }) =>
  reason ? (
    <Tooltip title={reason}>
      <span>{children}</span>
    </Tooltip>
  ) : (
    children
  );

const emptyBinding = (): NebiusBinding => ({
  projectID: "",
  serviceAccountID: "",
  publicKeyID: "",
  privateKeyPEM: "",
  ownsArtifactBucket: false,
});

const isBindingComplete = (binding: NebiusBinding): boolean =>
  Boolean(binding.projectID && binding.serviceAccountID && binding.publicKeyID && binding.privateKeyPEM);

const bindingFields: Array<{
  field: keyof Pick<NebiusBinding, "projectID" | "serviceAccountID" | "publicKeyID" | "privateKeyPEM">;
  label: string;
  description: string;
  placeholder: string;
  multiline?: boolean;
}> = [
  {
    field: "projectID",
    label: "Project ID",
    description: "The Nebius project that will be used for this binding",
    placeholder: "project-staging-4a7c92",
  },
  {
    field: "serviceAccountID",
    label: "Service Account ID",
    description: "Service account with project-level permissions to create and manage required infrastructure.",
    placeholder: "sa-example-staging",
  },
  {
    field: "publicKeyID",
    label: "Public Key ID",
    description: "The public key ID for the authorized key associated with this service account.",
    placeholder: "pk-staging-2d4f6b",
  },
  {
    field: "privateKeyPEM",
    label: "Private Key PEM",
    description: "Use the private key that matches this binding's Public Key ID.",
    placeholder: "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----",
    multiline: true,
  },
];

const BINDING_STATUS_MESSAGES: Record<string, string> = {
  PENDING: "Waiting to verify access. This usually takes a few minutes.",
  PENDING_UPDATE: "Changes saved. Waiting to verify access again.",
  DISCONNECTED: "Access to this project was lost. Check the service account and its key, then verify again.",
  DELETING: "This binding is being removed.",
  READY_TO_OFFBOARD: "This binding is ready to offboard.",
};

const getBindingStatusMessage = (binding: NebiusBinding) => {
  if (binding.status === "READY") {
    return "Access verified. This binding can be used for deployments.";
  }

  if (binding.status === "VERIFYING") {
    return binding.statusMessage || "Verifying access. This binding is being checked for deployment readiness.";
  }

  if (binding.status === "FAILED") {
    return binding.statusMessage || "Access verification failed. Review the binding details and verify again.";
  }

  if (!binding.status) return undefined;

  return BINDING_STATUS_MESSAGES[binding.status] ?? "Checking this binding. This page updates when its status changes.";
};

const getBindingStatusBannerStyle = (status?: string) => {
  switch (status) {
    case "READY":
      return {
        backgroundColor: colors.success50,
        borderColor: colors.success200,
        color: colors.success700,
        icon: <CheckCircleOutlineIcon fontSize="small" />,
      };
    case "PENDING":
    case "PENDING_UPDATE":
    case "VERIFYING":
      return {
        backgroundColor: colors.warning50,
        borderColor: colors.warning200,
        color: colors.warning700,
        icon: <HourglassEmptyIcon fontSize="small" />,
      };
    case "DISCONNECTED":
    case "FAILED":
      return {
        backgroundColor: colors.error50,
        borderColor: colors.error200,
        color: colors.error700,
        icon: <ErrorOutlineIcon fontSize="small" />,
      };
    default:
      return {
        backgroundColor: colors.gray50,
        borderColor: colors.gray200,
        color: colors.gray600,
        icon: <InfoOutlinedIcon fontSize="small" />,
      };
  }
};

const BindingStatusBanner = ({ binding, index }: { binding: NebiusBinding; index: number }) => {
  const message = getBindingStatusMessage(binding);

  if (!message) {
    return null;
  }

  const styles = getBindingStatusBannerStyle(binding.status);

  return (
    <Box sx={{ px: "24px", pb: "24px" }}>
      <Stack
        direction="row"
        gap="10px"
        alignItems="flex-start"
        sx={{
          backgroundColor: styles.backgroundColor,
          border: `1px solid ${styles.borderColor}`,
          borderRadius: "8px",
          color: styles.color,
          px: "14px",
          py: "12px",
        }}
      >
        <Box sx={{ color: styles.color, display: "flex" }}>{styles.icon}</Box>
        <Text
          size="small"
          weight="medium"
          color={styles.color}
          data-testid={cloudAccountsTestIds.bindingStatusMessage(index)}
        >
          {message}
        </Text>
      </Stack>
    </Box>
  );
};

const NebiusBindingsStep: React.FC<NebiusBindingsStepProps> = ({
  accountConfigId,
  nebiusTenantId,
  subscription,
  onBindingsSaved,
  onCreateAccount,
}) => {
  const snackbar = useSnackbar();
  // Typed values live apart from the polled server bindings, keyed by the saved binding's IDs,
  // so a poll never overwrites them and a reordered or changed set never moves them to another binding.
  const [edits, setEdits] = useState<Record<string, BindingEdits>>({});
  const [newBindings, setNewBindings] = useState<NebiusBinding[]>(() => (onCreateAccount ? [emptyBinding()] : []));
  const [expandedIndex, setExpandedIndex] = useState<number | false>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pollStartedAt = useRef<number | null>(null);

  const role = getEnumFromUserRoleString(subscription?.roleType);
  const canModifyBindings = role === roleEnum.Root || role === roleEnum.Admin;
  const roleDisabledReason = canModifyBindings ? undefined : NEBIUS_BINDINGS_ROLE_MESSAGE;

  const bindingsQuery = $api.useQuery(
    "get",
    "/2022-09-01-00/accountconfig/nebius/tenant/{nebiusTenantID}",
    {
      params: { path: { nebiusTenantID: nebiusTenantId ?? "" } },
      headers: { "x-ignore-global-error": true },
    },
    {
      // The tenant can already have an account config, so read it only once this account is linked to it.
      enabled: !!nebiusTenantId && !!accountConfigId,
      retry: 3,
      refetchInterval: (query) => {
        const bindingStatuses = (query.state.data?.nebiusBindings ?? []).map((binding) => binding.status ?? "");
        if (
          query.state.status === "error" ||
          bindingStatuses.every((status) => SETTLED_BINDING_STATUSES.includes(status))
        ) {
          pollStartedAt.current = null;
          return false;
        }
        pollStartedAt.current ??= Date.now();
        const elapsed = Date.now() - pollStartedAt.current;
        return elapsed < NEBIUS_STATUS_POLL_MAX_DURATION_MS ? getPollingInterval(elapsed) : false;
      },
    }
  );

  const serverBindings = bindingsQuery.data?.nebiusBindings ?? [];
  const serverBindingKeys = serverBindings.map(bindingKey);
  const bindings: NebiusBinding[] = [
    ...serverBindings.map((b, index) => ({
      projectID: b.projectID,
      serviceAccountID: b.serviceAccountID,
      publicKeyID: b.publicKeyID,
      privateKeyPEM: "",
      ownsArtifactBucket: b.ownsArtifactBucket,
      status: b.status,
      statusMessage: b.statusMessage,
      region: b.region,
      keyState: b.keyState,
      keyFingerprint: b.keyFingerprint,
      ...edits[serverBindingKeys[index]],
    })),
    ...newBindings,
  ];

  const updateBindingsMutation = $api.useMutation("put", "/2022-09-01-00/accountconfig/{id}", {
    // The request carries private keys, so the settled mutation leaves the cache at once.
    gcTime: 0,
    onSuccess: async () => {
      snackbar.showSuccess("Bindings updated successfully. Verifying...");
      onBindingsSaved?.();
      pollStartedAt.current = null;
      await bindingsQuery.refetch();
      // Drop the private keys from memory now that they're persisted
      setEdits({});
      setNewBindings([]);
    },
  });

  const isSaving = isSubmitting || updateBindingsMutation.isPending;

  const saveBindings = async (updatedBindings: NebiusBinding[]) => {
    if (onCreateAccount) {
      setIsSubmitting(true);
      try {
        await onCreateAccount(
          updatedBindings.map(({ projectID, serviceAccountID, publicKeyID, privateKeyPEM }) => ({
            projectID: projectID.trim(),
            serviceAccountID: serviceAccountID.trim(),
            publicKeyID: publicKeyID.trim(),
            privateKeyPEM,
          }))
        );
      } catch {
        // The global handler shows the error. The typed values stay for another try.
      } finally {
        setIsSubmitting(false);
      }
      return;
    }
    if (!accountConfigId) return;

    // A PUT replaces the whole set, so save only over the set that is on screen.
    const shownSetKey = bindingSetKey(serverBindings);
    setIsSubmitting(true);
    const latest = await bindingsQuery.refetch();
    setIsSubmitting(false);
    if (latest.isError) {
      snackbar.showError("The saved bindings could not be checked, so nothing was saved. Try again.");
      return;
    }
    if (bindingSetKey(latest.data?.nebiusBindings ?? []) !== shownSetKey) {
      snackbar.showError("The bindings of this cloud account changed. Review them and save again.");
      return;
    }
    updateBindingsMutation.mutate(
      {
        params: { path: { id: accountConfigId } },
        // nebiusBindings is a full replacement set — send every binding, never a subset,
        // or the omitted ones are deleted server-side. See isBindingComplete/assertBindingsComplete.
        body: {
          nebiusBindings: updatedBindings.map((b) => ({
            projectID: b.projectID,
            serviceAccountID: b.serviceAccountID,
            publicKeyID: b.publicKeyID,
            privateKeyPEM: b.privateKeyPEM,
            ownsArtifactBucket: b.ownsArtifactBucket,
          })),
        },
      },
      { onSuccess: () => updateBindingsMutation.reset() }
    );
  };

  // Every save rewrites the full binding set, and previously-saved bindings come back from the
  // API with their private key redacted. So the whole list has to be complete before we can
  // persist anything — otherwise the omitted bindings are deleted server-side.
  // The numbers are the ones on screen, also while one binding is being deleted.
  const assertBindingsComplete = (excludedIndex?: number): boolean => {
    const incomplete = bindings.flatMap((binding, index) =>
      index === excludedIndex || isBindingComplete(binding) ? [] : [index + 1]
    );

    if (incomplete.length === 0) return true;

    snackbar.showError(
      `Saving replaces all bindings for this tenant, so every binding must include its Private Key PEM. Complete Binding ${incomplete.join(", ")} first.`
    );
    return false;
  };

  const handleAddBinding = () => {
    setNewBindings((prev) => [...prev, emptyBinding()]);
    setExpandedIndex(bindings.length);
  };

  const handleDeleteBinding = (index: number) => {
    const draftIndex = index - serverBindings.length;
    if (draftIndex >= 0) {
      setNewBindings((prev) => prev.filter((_, i) => i !== draftIndex));
      setExpandedIndex(false);
      return;
    }

    if (!assertBindingsComplete(index)) return;
    void saveBindings(bindings.filter((_, i) => i !== index));
  };

  const handleFieldChange = (index: number, field: keyof BindingEdits, value: string) => {
    const draftIndex = index - serverBindings.length;
    if (draftIndex >= 0) {
      setNewBindings((prev) => prev.map((b, i) => (i === draftIndex ? { ...b, [field]: value } : b)));
    } else {
      const key = serverBindingKeys[index];
      setEdits((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }));
    }
  };

  const handleVerify = (index: number) => {
    if (!isBindingComplete(bindings[index])) {
      snackbar.showError("Please fill in all required fields before verifying.");
      return;
    }
    if (!assertBindingsComplete()) return;
    void saveBindings(bindings);
  };

  const isLoading = !onCreateAccount && !!nebiusTenantId && bindingsQuery.isPending;

  if (isLoading) {
    return (
      <CardWithTitle title="Bindings">
        <Stack alignItems="center" justifyContent="center" py="40px">
          <CircularProgress size={32} sx={{ marginLeft: 0 }} />
          <Text size="small" weight="regular" color={colors.gray500} mt={2}>
            Loading bindings...
          </Text>
        </Stack>
      </CardWithTitle>
    );
  }

  if (bindingsQuery.isError && bindingsQuery.data === undefined) {
    return (
      <CardWithTitle title="Bindings">
        <Stack alignItems="center" justifyContent="center" gap="12px" py="40px">
          <Text size="small" weight="regular" color={colors.gray500}>
            Bindings could not be loaded.
          </Text>
          <Button
            variant="outlined"
            size="small"
            sx={BUTTON_SX}
            onClick={() => void bindingsQuery.refetch()}
            disabled={bindingsQuery.isFetching}
            isLoading={bindingsQuery.isFetching}
          >
            Retry
          </Button>
        </Stack>
      </CardWithTitle>
    );
  }

  return (
    <CardWithTitle title="Bindings">
      <Stack gap="24px">
        {!canModifyBindings && (
          <Text size="small" weight="medium" color={colors.gray700}>
            {`${NEBIUS_BINDINGS_ROLE_MESSAGE}. Ask one of them to ${onCreateAccount ? "create this cloud account" : "use Modify Bindings on this cloud account"}.`}
          </Text>
        )}

        {bindings.length === 0 && (
          <Text size="small" weight="regular" color={colors.gray500}>
            No bindings configured yet. Click &quot;Add Binding&quot; to create one.
          </Text>
        )}

        {bindings.map((binding, index) => {
          const isDraft = !binding.status;
          const statusLabel = isDraft ? "Draft" : binding.status || "Unknown";
          const editKey = serverBindingKeys[index];
          const isEditing = isDraft || edits[editKey] !== undefined;
          const isFieldDisabled = binding.status === "READY" && !isEditing;
          const isSaved = index < serverBindings.length;
          const deleteDisabledReason =
            roleDisabledReason ??
            (isSaved && binding.ownsArtifactBucket
              ? "This binding holds the account's deployment artifacts and can't be removed"
              : isSaved && serverBindings.length === 1
                ? "A cloud account needs at least one binding"
                : undefined);

          return (
            <Accordion
              key={index}
              disableGutters
              expanded={expandedIndex === index}
              onChange={(_, expanded) => setExpandedIndex(expanded ? index : false)}
              sx={{
                border: `1px solid ${colors.gray200}`,
                borderRadius: "12px !important",
                boxShadow: "none",
                overflow: "hidden",
                "&:before": { display: "none" },
              }}
            >
              <AccordionSummary
                expandIcon={<KeyboardArrowUpIcon sx={{ color: colors.gray500 }} />}
                sx={{
                  px: "24px",
                  py: "16px",
                  borderBottom: expandedIndex === index ? `1px solid ${colors.gray200}` : "none",
                  "& .MuiAccordionSummary-content": { my: 0, minWidth: 0 },
                  "& .MuiAccordionSummary-expandIconWrapper": { transform: "rotate(180deg)" },
                  "& .MuiAccordionSummary-expandIconWrapper.Mui-expanded": { transform: "rotate(0deg)" },
                }}
              >
                <Stack gap="4px" width="100%" minWidth={0}>
                  <Stack direction="row" alignItems="center" gap="8px">
                    <Text size="medium" weight="semibold" color={colors.purple700}>
                      Binding {index + 1}
                    </Text>
                    <StatusChip
                      status={statusLabel}
                      {...(isDraft
                        ? { category: "unknown" as const }
                        : getAccountConfigStatusStylesAndLabel(statusLabel))}
                    />
                  </Stack>
                  <Text size="small" weight="regular" color={colors.gray600} ellipsis maxWidth="100%">
                    {binding.projectID || "New binding"}
                    {binding.region ? ` (${binding.region})` : ""}
                  </Text>
                </Stack>
              </AccordionSummary>

              <AccordionDetails sx={{ p: 0 }}>
                <Stack gap="24px" sx={{ p: "24px" }}>
                  {bindingFields.map(({ field, label, description, placeholder, multiline }) => {
                    const inputId = `nebius-binding-${index}-${field}`;
                    return (
                      // Same layout as GridDynamicField in the first step.
                      <div key={field} className="grid grid-cols-6">
                        <div className="col-span-2" style={{ paddingRight: "32px" }}>
                          <FieldLabel required htmlFor={inputId} sx={{ color: colors.gray700, fontWeight: "600" }}>
                            {label}
                          </FieldLabel>
                          <FieldDescription sx={{ mt: 0, color: colors.gray600 }}>{description}</FieldDescription>
                        </div>
                        <div className="col-span-4">
                          <DisabledReason reason={roleDisabledReason}>
                            <TextField
                              id={inputId}
                              placeholder={placeholder}
                              value={binding[field] || ""}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                handleFieldChange(index, field, e.target.value)
                              }
                              disabled={isFieldDisabled || !canModifyBindings}
                              {...(multiline && { multiline: true, minRows: 4, maxRows: 8 })}
                              data-testid={cloudAccountsTestIds.bindingField(index, field)}
                              sx={{ mt: 0 }}
                            />
                          </DisabledReason>
                        </div>
                      </div>
                    );
                  })}
                </Stack>

                <BindingStatusBanner binding={binding} index={index} />

                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  sx={{ borderTop: `1px solid ${colors.gray200}`, px: "24px", py: "16px" }}
                >
                  <Button
                    variant="outlined"
                    size="small"
                    fontColor={colors.error700}
                    outlineColor={colors.error300}
                    onClick={() => handleDeleteBinding(index)}
                    disabled={isSaving || !!deleteDisabledReason}
                    disabledMessage={deleteDisabledReason}
                    data-testid={cloudAccountsTestIds.bindingButton(index, "delete")}
                    sx={BUTTON_SX}
                  >
                    Delete
                  </Button>

                  {isFieldDisabled ? (
                    <Button
                      variant="outlined"
                      size="small"
                      onClick={() => setEdits((prev) => ({ ...prev, [editKey]: prev[editKey] ?? {} }))}
                      disabled={isSaving || !canModifyBindings}
                      disabledMessage={roleDisabledReason}
                      data-testid={cloudAccountsTestIds.bindingButton(index, "edit")}
                      sx={BUTTON_SX}
                    >
                      Edit
                    </Button>
                  ) : (
                    <Button
                      variant="contained"
                      size="small"
                      onClick={() => handleVerify(index)}
                      disabled={isSaving || !canModifyBindings || !isBindingComplete(binding)}
                      disabledMessage={
                        roleDisabledReason ??
                        (isBindingComplete(binding) ? undefined : "Fill in all fields to verify this binding")
                      }
                      isLoading={isSaving}
                      data-testid={cloudAccountsTestIds.bindingButton(index, "verify")}
                      sx={BUTTON_SX}
                    >
                      Verify
                    </Button>
                  )}
                </Stack>
              </AccordionDetails>
            </Accordion>
          );
        })}

        <Box>
          <Button
            variant="outlined"
            size="small"
            fontColor={colors.purple700}
            outlineColor={colors.purple200}
            startIcon={<AddIcon />}
            onClick={handleAddBinding}
            disabled={isSaving || !canModifyBindings}
            disabledMessage={roleDisabledReason}
            sx={BUTTON_SX}
            data-testid={cloudAccountsTestIds.addBindingButton}
          >
            Add Binding
          </Button>
        </Box>
      </Stack>
    </CardWithTitle>
  );
};

export default NebiusBindingsStep;
