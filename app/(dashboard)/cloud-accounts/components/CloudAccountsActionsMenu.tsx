import { useMemo } from "react";

import ActionMenu, { ActionMenuItem } from "@/components/ActionMenu";
import { cloudAccountsTestIds } from "src/constants/testIds/cloud-accounts";
import useSnackbar from "src/hooks/useSnackbar";
import { SetState } from "src/types/common/reactGenerics";
import { ResourceInstance } from "src/types/resourceInstance";
import { Subscription } from "src/types/subscription";
import { getResultParams } from "src/utils/instance";
import {
  getEnumFromUserRoleString,
  isOperationAllowedByRBAC,
  operationEnum,
  roleEnum,
  viewEnum,
} from "src/utils/isAllowedByRBAC";

import { NEBIUS_BINDINGS_ROLE_MESSAGE } from "../constants";
import { Overlay } from "../page";
import { isBringOwnVpcsSupported } from "../utils";

const NON_MODIFIABLE_VPC_STATUSES = new Set(["FAILED", "DELETING", "DELETED"]);

type CloudAccountsActionMenuProps = {
  instance?: ResourceInstance;
  subscription?: Subscription;
  disabled?: boolean;
  disabledMessage?: string;
  setOverlayType: SetState<Overlay>;
  setIsOverlayOpen: SetState<boolean>;
  onDeleteClick: () => void;
  onOffboardClick: () => void;
  onModifyBindingsClick: () => void;
  isSelectedInstanceReadyToOffboard: boolean;
  onConnectClick: () => void;
  onDisconnectClick: () => void;
  serviceModelType: string;
};

const CloudAccountsActionMenu: React.FC<CloudAccountsActionMenuProps> = ({
  instance,
  subscription,
  disabled = false,
  disabledMessage = "",
  setOverlayType,
  setIsOverlayOpen,
  onDeleteClick,
  onOffboardClick,
  onModifyBindingsClick,
  isSelectedInstanceReadyToOffboard,
  // serviceModelType,
  // onConnectClick,
  // onDisconnectClick,
}) => {
  const snackbar = useSnackbar();

  const actions = useMemo(() => {
    const res: (ActionMenuItem & { isLoading?: boolean })[] = [];

    const role = getEnumFromUserRoleString(subscription?.roleType);
    const isUpdateAllowedByRBAC = isOperationAllowedByRBAC(operationEnum.Update, role, viewEnum.Access_Resources);
    const deletionProtectionFeatureEnabled = instance?.resourceInstanceMetadata?.deletionProtection !== undefined;
    const isDeleteProtected = instance?.resourceInstanceMetadata?.deletionProtection === true;
    const isDeleting = instance?.status === "DELETING";
    const isModifyVpcStatusBlocked = NON_MODIFIABLE_VPC_STATUSES.has(instance?.status || "");
    const resultParams = getResultParams(instance);
    const instanceDescribeStatus = String(resultParams?.account_config_status || instance?.status || "").toUpperCase();
    const isInstanceReadyForVpcModification = instanceDescribeStatus === "READY";
    const isNebius = !!resultParams?.nebius_tenant_id;
    const cloudProvider =
      resultParams?.cloud_provider ||
      (resultParams?.aws_account_id
        ? "aws"
        : resultParams?.gcp_project_id
          ? "gcp"
          : resultParams?.azure_subscription_id
            ? "azure"
            : resultParams?.oci_tenancy_id
              ? "oci"
              : resultParams?.nebius_tenant_id
                ? "nebius"
                : resultParams?.cluster_name
                  ? "byoc-onprem"
                  : "");
    const isModifyVpcsSupportedProvider = isBringOwnVpcsSupported(cloudProvider);
    const hasLinkedAccountConfig = Boolean(resultParams?.cloud_provider_account_config_id);

    // const isDeploying = instance?.status === "DEPLOYING";
    // const isFailed = instance?.status === "FAILED";
    // const isAttaching = instance?.status === "ATTACHING";
    // const isConnecting = instance?.status === "CONNECTING";
    // const isDisconnected = instance?.status === "DISCONNECTED";

    // const isOnPremCopilot = serviceModelType === "ON_PREM_COPILOT";
    // const isReady = instance?.status === "READY";
    // const isDisconnecting = instance?.status === "DISCONNECTING";

    // const isDetaching = instance?.status === "DETACHING";
    // const isPendingDetaching = instance?.status === "PENDING_DETACHING";

    // const isDisconnectDisabled = !instance || isFailed || isAttaching || isConnecting || isDisconnected || isDeploying;

    // const isConnectDisabled =
    //   !instance || isFailed || isReady || isDisconnecting || isDetaching || isPendingDetaching || isDeploying;

    // const isDisconnectDisabledMessage = !instance
    //   ? "Please select a cloud account"
    //   : isFailed
    //     ? "Cloud account is not ready to disconnect"
    //     : isAttaching || isConnecting
    //       ? "Cloud account is connecting"
    //       : isDisconnected
    //         ? "Cloud account is disconnected"
    //         : isDeploying
    //           ? "Please wait for the instance to get to Ready state"
    //           : "";
    // const isConnectDisabledMessage = !instance
    //   ? "Please select a cloud account"
    //   : isFailed
    //     ? "Cloud account is not ready to connect"
    //     : isReady
    //       ? "Cloud account is already connected"
    //       : isDisconnecting || isDetaching || isPendingDetaching
    //         ? "Cloud account is disconnecting"
    //         : isDeploying
    //           ? "Please wait for the instance to get to Ready state"
    //           : "";

    // Delete action
    const isDeleteDisabled = !instance || isDeleting || isSelectedInstanceReadyToOffboard;

    const isDeleteDisabledMessage = !instance
      ? "Please select a cloud account"
      : isDeleting
        ? "Cloud account deletion is already in progress"
        : isDeleteProtected && deletionProtectionFeatureEnabled
          ? "Cloud account has delete protection enabled"
          : "";

    res.push({
      dataTestId: "delete-action-button",
      label: "Delete",
      isDisabled: isDeleteDisabled || isDeleteProtected,
      onClick: onDeleteClick,
      disabledMessage: isDeleteDisabledMessage,
    });

    // Offboard action
    const isOffboardDisabled = !isSelectedInstanceReadyToOffboard;

    const offboardingDisabledMessage = !instance
      ? "Please select a cloud account"
      : isOffboardDisabled
        ? "Cloud account is not ready to offboard"
        : "";

    res.push({
      dataTestId: "offboard-action-button",
      label: "Offboard",
      isDisabled: isOffboardDisabled,
      onClick: onOffboardClick,
      disabledMessage: offboardingDisabledMessage,
    });

    if (isNebius) {
      const canModifyBindings = role === roleEnum.Root || role === roleEnum.Admin;
      const modifyBindingsDisabledMessage = !canModifyBindings
        ? NEBIUS_BINDINGS_ROLE_MESSAGE
        : isDeleting
          ? "Bindings cannot be modified while the cloud account is being deleted"
          : isSelectedInstanceReadyToOffboard
            ? "Bindings cannot be modified once the cloud account is ready to offboard"
            : !hasLinkedAccountConfig
              ? "Bindings can be modified once the cloud account is set up. If the setup failed, delete the cloud account and create it again"
              : "";

      res.push({
        dataTestId: cloudAccountsTestIds.modifyBindingsAction,
        label: "Modify Bindings",
        isDisabled: !!modifyBindingsDisabledMessage,
        onClick: () => {
          if (modifyBindingsDisabledMessage) return;
          onModifyBindingsClick();
        },
        disabledMessage: modifyBindingsDisabledMessage,
      });
    }

    const isModifyVpcsDisabled =
      !instance ||
      isModifyVpcStatusBlocked ||
      !isUpdateAllowedByRBAC ||
      !isModifyVpcsSupportedProvider ||
      !hasLinkedAccountConfig ||
      !isInstanceReadyForVpcModification;
    const modifyVpcsDisabledMessage = !instance
      ? "Please select a cloud account"
      : isModifyVpcStatusBlocked
        ? "Modify VPCs is not allowed for failed or deleting/deleted cloud accounts"
        : !isUpdateAllowedByRBAC
          ? "Unauthorized to modify VPCs"
          : !isModifyVpcsSupportedProvider
            ? "Modify VPCs is available for AWS, GCP, and Azure cloud accounts only"
            : !hasLinkedAccountConfig
              ? "Modify VPCs requires a linked cloud provider account config"
              : !isInstanceReadyForVpcModification
                ? `Modify VPCs is unavailable while the instance status is ${instanceDescribeStatus || "not ready"}. Wait until the instance is READY.`
                : "";

    res.push({
      dataTestId: "modify-vpcs-action-button",
      label: "Modify VPCs",
      isDisabled: isModifyVpcsDisabled,
      onClick: () => {
        if (isModifyVpcsDisabled) return;
        setIsOverlayOpen(true);
        setOverlayType("modify-vpcs");
      },
      disabledMessage: modifyVpcsDisabledMessage,
    });

    // if (isOnPremCopilot) {
    //   res.push({
    //     dataTestId: "connect-button",
    //     label: "Connect",
    //     isDisabled: isConnectDisabled || !isUpdateAllowedByRBAC,
    //     onClick: () => {
    //       if (!instance) return snackbar.showError("Please select a cloud account");
    //       onConnectClick();
    //     },
    //     disabledMessage: !isUpdateAllowedByRBAC ? "Unauthorized to connect cloud account" : isConnectDisabledMessage,
    //   });
    //   res.push({
    //     dataTestId: "disconnect-button",
    //     label: "Disconnect",
    //     isDisabled: isDisconnectDisabled || !isUpdateAllowedByRBAC,
    //     onClick: () => {
    //       if (!instance) return snackbar.showError("Please select a cloud account");
    //       onDisconnectClick();
    //     },
    //     disabledMessage: !isUpdateAllowedByRBAC
    //       ? "Unauthorized to disconnect cloud account"
    //       : isDisconnectDisabledMessage,
    //   });
    // }

    if (deletionProtectionFeatureEnabled) {
      res.push({
        dataTestId: "enable-deletion-protection-button",
        label: "Enable Delete Protection",
        isDisabled: isDeleteProtected || !isUpdateAllowedByRBAC || isDeleting,
        onClick: () => {
          if (!instance) return snackbar.showError("Please select an instance");
          setIsOverlayOpen(true);
          setOverlayType("enable-deletion-protection-dialog");
        },
        disabledMessage: !instance
          ? "Please select an instance"
          : isDeleting
            ? "Cloud account is being deleted"
            : isDeleteProtected
              ? "Delete protection is already enabled"
              : !isUpdateAllowedByRBAC
                ? "Unauthorized to enable delete protection"
                : "",
      });

      res.push({
        dataTestId: "disable-deletion-protection-button",
        label: "Disable Delete Protection",
        isDisabled: !isDeleteProtected || !isUpdateAllowedByRBAC || isDeleting,
        onClick: () => {
          if (!instance) return snackbar.showError("Please select an instance");
          setIsOverlayOpen(true);
          setOverlayType("disable-deletion-protection-dialog");
        },
        disabledMessage: !instance
          ? "Please select an instance"
          : isDeleting
            ? "Cloud account is being deleted"
            : !isDeleteProtected
              ? "Delete protection is already disabled"
              : !isUpdateAllowedByRBAC
                ? "Unauthorized to disable delete protection"
                : "",
      });
    }

    return res;
  }, [
    instance,
    subscription,
    isSelectedInstanceReadyToOffboard,
    onDeleteClick,
    onOffboardClick,
    onModifyBindingsClick,
    // onConnectClick,
    // onDisconnectClick,
    // serviceModelType,
    setIsOverlayOpen,
    setOverlayType,
    snackbar,
  ]);

  return <ActionMenu disabledMessage={disabledMessage} disabled={disabled} menuItems={actions} />;
};

export default CloudAccountsActionMenu;
