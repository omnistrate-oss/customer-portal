"use client";

import { Box, Stack } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import CloudProviderRadio from "app/(dashboard)/components/CloudProviderRadio/CloudProviderRadio";
import SubscriptionMenu from "app/(dashboard)/components/SubscriptionMenu/SubscriptionMenu";
import SubscriptionPlanRadio from "app/(dashboard)/components/SubscriptionPlanRadio/SubscriptionPlanRadio";
import { getServiceMenuItems } from "app/(dashboard)/instances/utils";
import { useFormik } from "formik";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";

import { FormConfiguration } from "components/DynamicForm/types";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import { $api } from "src/api/query";
import { getResourceInstanceDetails } from "src/api/resourceInstance";
import CardWithTitle from "src/components/Card/CardWithTitle";
import CircularProgress from "src/components/CircularProgress/CircularProgress";
import StatusChip from "src/components/StatusChip/StatusChip";
import { Text } from "src/components/Typography/Typography";
import { cloudProviderLongLogoMap } from "src/constants/cloudProviders";
import useEnvironmentType from "src/hooks/useEnvironmentType";
import useSnackbar from "src/hooks/useSnackbar";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { selectUserrootData } from "src/slices/userDataSlice";
import { colors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { ServiceOffering } from "src/types/serviceOffering";
import {
  getAwsBootstrapArn,
  getAzureBootstrapShellCommand,
  getGcpBootstrapShellCommand,
  getGcpServiceEmail,
} from "src/utils/accountConfig/accountConfig";
import { CLOUD_PROVIDER_DEFAULT_CREATION_METHOD } from "src/utils/constants/accountConfig";
import { getResultParams, isPrivateLinkEnabled } from "src/utils/instance";
import { getPollingInterval } from "src/utils/polling";

import { CloudAccountValidationSchema, NEBIUS_STATUS_POLL_MAX_DURATION_MS } from "../constants";
import useCloudNativeNetworks from "../hooks/useCloudNativeNetworks";
import { getInitialValues, getValidSubscriptionForInstanceCreation, hasCloudNativeVpcConfiguration } from "../utils";

import CloudAccountSummaryCard, { SummarySection } from "./CloudAccountSummaryCard";
import CustomLabelDescription from "./CustomLabelDescription";
import SetupPrivateClusterDialog from "./SetupPrivateClusterDialog";
import AddNewAccountStep from "./steps/AddNewAccountStep";
import ConfigureVPCsStep from "./steps/ConfigureVPCsStep";
import GrantAccessStep from "./steps/GrantAccessStep";
import NebiusBindingsStep, { type NebiusBindingInput } from "./steps/NebiusBindingsStep";
import WizardStepper, { WizardStep } from "./WizardStepper";

type CloudAccountWizardProps = {
  initialFormValues?: any;
  selectedInstance?: ResourceInstance;
  onClose: () => void;
  instances: ResourceInstance[];
};

const ALLOW_NEW_CLOUD_NATIVE_NETWORK_CREATION = true;
const READY_STATUSES = ["READY", "RUNNING", "COMPLETE"];

const CloudAccountWizard: React.FC<CloudAccountWizardProps> = ({
  initialFormValues,
  selectedInstance,
  onClose,
  instances,
}) => {
  const queryClient = useQueryClient();
  const environmentType = useEnvironmentType();
  const snackbar = useSnackbar();
  const selectUser = useSelector(selectUserrootData);

  const {
    serviceOfferings,
    isFetchingServiceOfferings,
    servicesObj,
    serviceOfferingsObj,
    subscriptions,
    subscriptionsObj,
    isSubscriptionsPending,
  } = useGlobalData();

  // ─── Step state ──────────────────────────────────────────────────────────
  const [currentStep, setCurrentStep] = useState<WizardStep>(0);
  const [clickedInstance, setClickedInstance] = useState<ResourceInstance | undefined>();
  const hasShownVpcRefreshError = useRef(false);
  const [showPrivateClusterDialog, setShowPrivateClusterDialog] = useState(false);
  const [createdInstanceId, setCreatedInstanceId] = useState<string>("");
  const selectedInstanceParams = useMemo(() => getResultParams(selectedInstance), [selectedInstance]);
  const hasSelectedInstanceCloudNativeVpc = hasCloudNativeVpcConfiguration(selectedInstanceParams);

  const vpcContextKey = `${selectedInstance?.id || "new"}:${clickedInstance?.id || "none"}`;

  // ─── Service/plan/subscription data ──────────────────────────────────────
  const allInstances: ResourceInstance[] = instances;
  const subscriptionInstanceCountHash = useMemo(() => {
    const hash: Record<string, number> = {};
    allInstances.forEach((instance) => {
      const subId = instance.subscriptionId as string;
      hash[subId] = (hash[subId] || 0) + 1;
    });
    return hash;
  }, [allInstances]);

  const byoaServiceOfferings = useMemo(
    () => serviceOfferings.filter((o) => o.serviceModelType === "BYOA" || o.serviceModelType === "ON_PREM_COPILOT"),
    [serviceOfferings]
  );

  const byoaServiceOfferingsObj: Record<string, Record<string, ServiceOffering>> = useMemo(
    () =>
      byoaServiceOfferings.reduce(
        (acc, o) => {
          acc[o.serviceId] = acc[o.serviceId] || {};
          acc[o.serviceId][o.productTierID] = o;
          return acc;
        },
        {} as Record<string, Record<string, ServiceOffering>>
      ),
    [byoaServiceOfferings]
  );

  const byoaSubscriptions = useMemo(
    () => subscriptions.filter((sub) => byoaServiceOfferingsObj[sub.serviceId]?.[sub.productTierId]),
    [subscriptions, byoaServiceOfferingsObj]
  );

  // ─── Create cloud account mutation ─────────────────────────────────────────
  const createCloudAccountMutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}",
    {
      onSuccess: async (response) => {
        const values = formData.values;
        const instanceId = response.id;
        const { serviceId, servicePlanId } = values;
        const offering = byoaServiceOfferingsObj[serviceId]?.[servicePlanId];
        const selectedResource = offering?.resourceParameters.find((r) =>
          r.resourceId.startsWith("r-injectedaccountconfig")
        );

        const resourceInstanceResponse = await getResourceInstanceDetails(
          offering?.serviceProviderId,
          offering?.serviceURLKey,
          offering?.serviceAPIVersion,
          offering?.serviceEnvironmentURLKey,
          offering?.serviceModelURLKey,
          offering?.productTierURLKey,
          selectedResource?.urlKey,
          instanceId,
          values.subscriptionId
        );

        const resourceInstance = resourceInstanceResponse.data;

        // Build result params to populate locally before polling updates them
        const instanceResultParams = getResultParams(resourceInstance);
        const resultParams: Record<string, any> = {
          ...instanceResultParams,
          cloud_provider: values.cloudProvider,
          account_configuration_method: values.accountConfigurationMethod,
          allow_new_cloud_native_network_creation: ALLOW_NEW_CLOUD_NATIVE_NETWORK_CREATION,
        };

        if (values.cloudProvider === "aws") {
          resultParams.aws_account_id = values.awsAccountId;
          resultParams.aws_bootstrap_role_arn = getAwsBootstrapArn(values.awsAccountId);
        } else if (values.cloudProvider === "gcp") {
          resultParams.gcp_project_id = values.gcpProjectId;
          resultParams.gcp_project_number = values.gcpProjectNumber;
          resultParams.gcp_service_account_email = getGcpServiceEmail(
            values.gcpProjectId,
            selectUser?.orgId.toLowerCase()
          );
        } else if (values.cloudProvider === "azure") {
          resultParams.azure_subscription_id = values.azureSubscriptionId;
          resultParams.azure_tenant_id = values.azureTenantId;
        } else if (values.cloudProvider === "oci") {
          resultParams.oci_tenancy_id = values.ociTenancyId;
          resultParams.oci_domain_id = values.ociDomainId;
        } else if (values.cloudProvider === "nebius") {
          resultParams.nebius_tenant_id = values.nebiusTenantId;
        }

        // Update query cache
        queryClient.setQueryData(
          ["get", "/2022-09-01-00/resource-instance", { params: { query: { environmentType } } }],
          (oldData: any) => ({
            resourceInstances: [
              ...(oldData?.resourceInstances || []).filter((inst: any) => inst.id !== resourceInstance?.id),
              { ...(resourceInstance || {}), result_params: resultParams },
            ],
          })
        );

        const instanceWithParams: ResourceInstance = {
          ...resourceInstance,
          id: resourceInstance?.id || instanceId,
          subscriptionId: resourceInstance?.subscriptionId || values.subscriptionId,
          result_params: resultParams,
        } as ResourceInstance;

        setClickedInstance(instanceWithParams);

        if (values.cloudProvider === "byoc-onprem") {
          // Private/OnPrem accounts don't need Grant Access or Configure VPCs steps
          snackbar.showSuccess("Cloud Account created successfully");
          setCreatedInstanceId(instanceId as string);
          setShowPrivateClusterDialog(true);
          return;
        }

        setCurrentStep(1); // Move to Grant Access step
      },
      // A Nebius request carries private keys, so the settled mutation leaves the cache at once.
      gcTime: 0,
    }
  );

  const createCloudAccount = async (values: any, nebiusBindings?: NebiusBindingInput[]) => {
    const { serviceId, servicePlanId } = values;
    const offering = byoaServiceOfferingsObj[serviceId]?.[servicePlanId];

    let requestParams: Record<string, any> = {};
    if (values.cloudProvider === "aws") {
      requestParams = {
        cloud_provider: values.cloudProvider,
        aws_account_id: values.awsAccountId,
        account_configuration_method: values.accountConfigurationMethod,
        aws_bootstrap_role_arn: getAwsBootstrapArn(values.awsAccountId),
        allow_new_cloud_native_network_creation: ALLOW_NEW_CLOUD_NATIVE_NETWORK_CREATION,
      };
    } else if (values.cloudProvider === "gcp") {
      requestParams = {
        cloud_provider: values.cloudProvider,
        gcp_project_id: values.gcpProjectId,
        gcp_project_number: values.gcpProjectNumber,
        account_configuration_method: values.accountConfigurationMethod,
        gcp_service_account_email: getGcpServiceEmail(values.gcpProjectId, selectUser?.orgId.toLowerCase()),
        allow_new_cloud_native_network_creation: ALLOW_NEW_CLOUD_NATIVE_NETWORK_CREATION,
      };
    } else if (values.cloudProvider === "azure") {
      requestParams = {
        cloud_provider: values.cloudProvider,
        azure_subscription_id: values.azureSubscriptionId,
        azure_tenant_id: values.azureTenantId,
        account_configuration_method: values.accountConfigurationMethod,
        allow_new_cloud_native_network_creation: ALLOW_NEW_CLOUD_NATIVE_NETWORK_CREATION,
      };
    } else if (values.cloudProvider === "oci") {
      requestParams = {
        cloud_provider: values.cloudProvider,
        oci_tenancy_id: values.ociTenancyId,
        oci_domain_id: values.ociDomainId,
        account_configuration_method: values.accountConfigurationMethod,
        allow_new_cloud_native_network_creation: ALLOW_NEW_CLOUD_NATIVE_NETWORK_CREATION,
      };
    } else if (values.cloudProvider === "byoc-onprem") {
      requestParams = {
        cloud_provider: values.cloudProvider,
        cluster_name: values.clusterName,
        cluster_description: values.clusterDescription || undefined,
        account_configuration_method: values.accountConfigurationMethod || "Terraform",
      };
    } else if (values.cloudProvider === "nebius") {
      requestParams = {
        cloud_provider: values.cloudProvider,
        nebius_tenant_id: values.nebiusTenantId,
        nebius_bindings: nebiusBindings,
        account_configuration_method: values.accountConfigurationMethod || "Terraform",
      };
    }

    const resource = offering?.resourceParameters.find((r) => r.resourceId.startsWith("r-injectedaccountconfig"));
    if (!resource) return snackbar.showError("BYOA Resource not found");

    await createCloudAccountMutation.mutateAsync({
      params: {
        path: {
          serviceProviderId: offering.serviceProviderId,
          serviceKey: offering.serviceURLKey,
          serviceAPIVersion: offering.serviceAPIVersion,
          serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
          serviceModelKey: offering.serviceModelURLKey,
          productTierKey: offering.productTierURLKey,
          resourceKey: resource.urlKey,
        },
        query: { subscriptionId: values.subscriptionId },
      },
      body: {
        cloud_provider: values.cloudProvider,
        requestParams,
      },
    });
  };

  // ─── Form ─────────────────────────────────────────────────────────────────
  const formData = useFormik({
    initialValues: getInitialValues(
      initialFormValues,
      selectedInstance,
      byoaSubscriptions,
      byoaServiceOfferingsObj,
      byoaServiceOfferings,
      allInstances
    ),
    // Creation updates the instance cache before advancing the wizard. Disable reinitialization
    // during the mutation so the intermediate render cannot clear the now-consumed subscription.
    enableReinitialize: currentStep === 0 && createCloudAccountMutation.isIdle,
    validationSchema: CloudAccountValidationSchema,
    onSubmit: (values) => {
      // Setting up a Nebius account fails without bindings, so the next step creates it together with them.
      if (values.cloudProvider === "nebius") return setCurrentStep(1);
      void createCloudAccount(values).catch(() => undefined);
    },
  });

  const { values, setFieldValue } = formData;

  const fetchClickedInstanceDetails = useCallback(async () => {
    const instance = clickedInstance || selectedInstance;
    const rp = getResultParams(instance);
    if (!instance || !rp) return;
    const subscription = subscriptionsObj[instance.subscriptionId as string];
    const offering = serviceOfferingsObj[subscription?.serviceId]?.[subscription?.productTierId];
    const resource = offering?.resourceParameters?.find((r) => r.resourceId.startsWith("r-injectedaccountconfig"));
    return getResourceInstanceDetails(
      offering?.serviceProviderId,
      offering?.serviceURLKey,
      offering?.serviceAPIVersion,
      offering?.serviceEnvironmentURLKey,
      offering?.serviceModelURLKey,
      offering?.productTierURLKey,
      resource?.urlKey,
      instance.id,
      instance.subscriptionId
    );
  }, [clickedInstance, selectedInstance, serviceOfferingsObj, subscriptionsObj]);

  // Nebius verifies access after bindings are saved, so refresh the account until it is READY.
  const [nebiusBindingsSavedAt, setNebiusBindingsSavedAt] = useState<number>();
  const nebiusAccountRefreshQuery = useQuery({
    queryKey: ["cloud-account-wizard-nebius-refresh", clickedInstance?.id, nebiusBindingsSavedAt],
    queryFn: async () => (await fetchClickedInstanceDetails())?.data ?? null,
    enabled: currentStep === 1 && nebiusBindingsSavedAt !== undefined,
    retry: 3,
    refetchInterval: (query) => {
      const status = String(query.state.data?.status ?? "").toUpperCase();
      const elapsed = Date.now() - (nebiusBindingsSavedAt ?? 0);
      // Polls on through FAILED: a re-saved account can report its old FAILED status first.
      if (query.state.status === "error" || READY_STATUSES.includes(status)) return false;
      return elapsed < NEBIUS_STATUS_POLL_MAX_DURATION_MS ? getPollingInterval(elapsed) : false;
    },
  });
  const refreshedInstance = nebiusAccountRefreshQuery.data ?? undefined;

  const accountConfigId = useMemo(() => {
    const rp = getResultParams(refreshedInstance || clickedInstance || selectedInstance);
    return typeof rp?.cloud_provider_account_config_id === "string" ? rp.cloud_provider_account_config_id : undefined;
  }, [clickedInstance, selectedInstance, refreshedInstance]);

  const accountConfigStatus = useMemo(() => {
    const instance = refreshedInstance || clickedInstance || selectedInstance;
    const rp = getResultParams(instance);
    // Prefer the latest top-level instance status, then fall back to result_params.
    if (typeof instance?.status === "string") return instance.status;
    if (typeof rp?.account_config_status === "string") return rp.account_config_status;
    return undefined;
  }, [clickedInstance, selectedInstance, refreshedInstance]);

  const privateConnectivityEnabled = isPrivateLinkEnabled(getResultParams(clickedInstance || selectedInstance));

  const isAccountConfigReady = Boolean(
    accountConfigStatus && READY_STATUSES.includes(accountConfigStatus.toUpperCase())
  );

  // ─── VPC step state ───────────────────────────────────────────────────────
  const {
    vpcValues,
    setVpcValues,
    availableRegions,
    availableVpcs,
    isLoadingVpcs,
    isFetchingVPCs,
    isImporting,
    bringOwnVpcsLocked,
    emptyStateMessage,
    handleResync,
    handleImport,
    handleUnimport,
  } = useCloudNativeNetworks({
    accountConfigId,
    isAccountConfigReady,
    hasExistingCloudNativeVpc: hasSelectedInstanceCloudNativeVpc,
    contextKey: vpcContextKey,
    enabled: currentStep === 2,
    autoSyncWhenEmpty: true,
  });

  const updateCloudAccountVpcMutation = $api.useMutation(
    "patch",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}",
    {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ["get", "/2022-09-01-00/resource-instance"] });
        onClose();
      },
      onError: () => snackbar.showError("Failed to update VPC configuration. Please try again."),
    }
  );

  // ─── Grant Access derived data ─────────────────────────────────────────────
  const cloudFormationTemplateUrl = useMemo(() => {
    const rp = getResultParams(clickedInstance);
    return rp?.cloudformation_url || rp?.cloudformation_url_no_lb;
  }, [clickedInstance]);

  const gcpBootstrapShellCommand = useMemo(() => {
    const rp = getResultParams(clickedInstance);
    return (
      rp?.gcp_bootstrap_shell_script ||
      (rp?.cloud_provider_account_config_id
        ? getGcpBootstrapShellCommand(rp.cloud_provider_account_config_id)
        : undefined)
    );
  }, [clickedInstance]);

  const azureBootstrapShellCommand = useMemo(() => {
    const rp = getResultParams(clickedInstance);
    return (
      rp?.azure_bootstrap_shell_script ||
      (rp?.cloud_provider_account_config_id
        ? getAzureBootstrapShellCommand(rp.cloud_provider_account_config_id)
        : undefined)
    );
  }, [clickedInstance]);

  const accountInstructionDetails = useMemo(() => {
    const rp = getResultParams(clickedInstance);
    if (rp?.aws_account_id) return { awsAccountID: rp.aws_account_id };
    if (rp?.gcp_project_id) return { gcpProjectID: rp.gcp_project_id, gcpProjectNumber: rp.gcp_project_number };
    if (rp?.azure_subscription_id)
      return { azureSubscriptionID: rp.azure_subscription_id, azureTenantID: rp.azure_tenant_id };
    if (rp?.oci_tenancy_id)
      return {
        ociTenancyID: rp.oci_tenancy_id,
        ociDomainID: rp.oci_domain_id,
        ociBootstrapShellCommand: rp.oci_bootstrap_shell_script,
      };
    return {};
  }, [clickedInstance]);

  useEffect(() => {
    // Poll until we have a valid account config ID and the account is READY
    const needsAccountConfigId = !accountConfigId;
    const needsReadyStatus = accountConfigId && !isAccountConfigReady;
    if (
      currentStep !== 2 ||
      !vpcValues.bringOwnVpcs ||
      !clickedInstance ||
      (!needsAccountConfigId && !needsReadyStatus)
    )
      return;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout>;

    const refreshAccountConfigId = async () => {
      try {
        const response = await fetchClickedInstanceDetails();
        const resourceInstance = response?.data;
        const refreshedParams = getResultParams(resourceInstance);
        if (!cancelled && refreshedParams) {
          setClickedInstance((prev) =>
            prev
              ? {
                  ...prev,
                  status: resourceInstance?.status || prev?.status,
                  result_params: { ...getResultParams(prev), ...refreshedParams },
                }
              : prev
          );
          // If still not ready, retry after a delay
          const status = String(resourceInstance?.status || refreshedParams.account_config_status || "").toUpperCase();
          if (!(status && (READY_STATUSES.includes(status) || status === "FAILED")) && !cancelled) {
            retryTimer = setTimeout(refreshAccountConfigId, 5000);
          }
        }
      } catch {
        if (!cancelled && !hasShownVpcRefreshError.current) {
          hasShownVpcRefreshError.current = true;
          snackbar.showError(
            "Unable to refresh account configuration. Wait a moment and try again. If this continues, verify setup in Grant Access."
          );
        }
      }
    };

    void refreshAccountConfigId();
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
    };
  }, [
    accountConfigId,
    isAccountConfigReady,
    clickedInstance,
    currentStep,
    fetchClickedInstanceDetails,
    snackbar,
    vpcValues.bringOwnVpcs,
  ]);

  // ─── Form configuration for Step 1 ────────────────────────────────────────
  const { serviceId, servicePlanId, cloudProvider } = values;

  const serviceMenuItems = useMemo(() => getServiceMenuItems(byoaServiceOfferings), [byoaServiceOfferings]);
  const subscriptionMenuItems = useMemo(
    () => byoaSubscriptions.filter((sub) => sub.productTierId === servicePlanId),
    [byoaSubscriptions, servicePlanId]
  );

  const formConfiguration: FormConfiguration = useMemo(
    () => ({
      footer: { submitButton: { create: "Create" } },
      sections: [
        {
          title: "Standard Information",
          fields: [
            {
              dataTestId: "service-name-select",
              label: "Product Name",
              subLabel: "Select the Product you want to deploy in this cloud account",
              name: "serviceId",
              type: "select",
              required: true,
              emptyMenuText: "No Products available",
              isLoading: isFetchingServiceOfferings,
              menuItems: serviceMenuItems,
              isHidden: serviceMenuItems.length === 1,
              disabled: false,
              onChange: (e: any) => {
                const sid = e.target.value;
                const subscription = getValidSubscriptionForInstanceCreation(
                  byoaServiceOfferingsObj,
                  byoaSubscriptions,
                  allInstances,
                  sid
                );
                const planId = subscription?.productTierId || "";
                const subId = subscription?.id || "";
                const offering = byoaServiceOfferingsObj[sid]?.[planId];
                const cp = offering?.cloudProviders?.[0] || "";
                setFieldValue("servicePlanId", planId);
                setFieldValue("subscriptionId", subId);
                setFieldValue("cloudProvider", cp);
                setFieldValue("accountConfigurationMethod", CLOUD_PROVIDER_DEFAULT_CREATION_METHOD[cp]);
                formData.setFieldTouched("servicePlanId", false);
                formData.setFieldTouched("subscriptionId", false);
                formData.setFieldTouched("cloudProvider", false);
              },
              previewValue: servicesObj[values.serviceId]?.serviceName,
            },
            {
              label: "Subscription Plan",
              subLabel: "Select the subscription plan plans",
              name: "servicePlanId",
              required: true,
              customComponent: (
                <SubscriptionPlanRadio
                  disabled={false}
                  servicePlans={Object.values(byoaServiceOfferingsObj[serviceId] || {}).sort((a, b) =>
                    a.productTierName.localeCompare(b.productTierName)
                  )}
                  name="servicePlanId"
                  formData={formData}
                  // @ts-ignore – SubscriptionPlanRadio onChange signature is broader than the typed prop
                  onChange={(planId: string, subId?: string) => {
                    const offering = byoaServiceOfferingsObj[serviceId]?.[planId];
                    const cp = offering?.cloudProviders?.[0] || "";
                    setFieldValue("cloudProvider", cp);
                    setFieldValue("accountConfigurationMethod", CLOUD_PROVIDER_DEFAULT_CREATION_METHOD[cp]);
                    const subscription = getValidSubscriptionForInstanceCreation(
                      byoaServiceOfferingsObj,
                      byoaSubscriptions,
                      allInstances,
                      serviceId,
                      planId
                    );
                    setFieldValue("subscriptionId", subId || subscription?.id || "");
                    formData.setFieldTouched("subscriptionId", false);
                    formData.setFieldTouched("cloudProvider", false);
                  }}
                  subscriptionInstancesNumHash={subscriptionInstanceCountHash}
                />
              ),
              previewValue: serviceOfferingsObj[values.serviceId]?.[values.servicePlanId]?.productTierName,
            },
            {
              dataTestId: "subscription-select",
              label: "Subscription",
              subLabel: "Select subscription",
              name: "subscriptionId",
              required: true,
              isHidden: subscriptionMenuItems.length === 0,
              customComponent: (
                <SubscriptionMenu
                  field={{
                    name: "subscriptionId",
                    value: values.subscriptionId,
                    isLoading: isSubscriptionsPending,
                    disabled: false,
                    emptyMenuText: !serviceId
                      ? "Select a Product"
                      : !servicePlanId
                        ? "Select a subscription plan"
                        : "No subscriptions available",
                  }}
                  formData={formData}
                  subscriptions={subscriptionMenuItems}
                  subscriptionInstanceCountHash={subscriptionInstanceCountHash}
                />
              ),
              previewValue: subscriptionsObj[values.subscriptionId]?.id,
            },
            {
              label: "Cloud Provider",
              subLabel: "Select the cloud provider",
              name: "cloudProvider",
              required: true,
              isHidden: !serviceId || !servicePlanId,
              customComponent: (
                <CloudProviderRadio
                  cloudProviders={byoaServiceOfferingsObj[serviceId]?.[servicePlanId]?.cloudProviders || []}
                  name="cloudProvider"
                  formData={formData}
                  // @ts-ignore – CloudProviderRadio onChange signature is broader than the typed prop
                  onChange={(cp: string) => {
                    setFieldValue("accountConfigurationMethod", CLOUD_PROVIDER_DEFAULT_CREATION_METHOD[cp]);
                  }}
                  disabled={false}
                />
              ),
              previewValue: !cloudProvider
                ? null
                : () => cloudProviderLongLogoMap[values.cloudProvider as keyof typeof cloudProviderLongLogoMap],
            },
            {
              dataTestId: "aws-account-id-input",
              label: "AWS Account ID",
              subLabel: "AWS Account ID to use for the account",
              description: <CustomLabelDescription variant="aws" />,
              name: "awsAccountId",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "aws",
              previewValue: cloudProvider === "aws" ? values.awsAccountId : null,
            },
            {
              dataTestId: "gcp-project-id-input",
              label: "GCP Project ID",
              subLabel: "GCP Project ID to use for the account",
              description: <CustomLabelDescription variant="gcpProjectId" />,
              name: "gcpProjectId",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "gcp",
              previewValue: cloudProvider === "gcp" ? values.gcpProjectId : null,
            },
            {
              dataTestId: "gcp-project-number-input",
              label: "GCP Project Number",
              subLabel: "GCP Project Number to use for the account",
              description: <CustomLabelDescription variant="gcpProjectNumber" />,
              name: "gcpProjectNumber",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "gcp",
              previewValue: cloudProvider === "gcp" ? values.gcpProjectNumber : null,
            },
            {
              dataTestId: "azure-subscription-id-input",
              label: "Azure Subscription ID",
              subLabel: "Azure Subscription ID to use for the account",
              description: <CustomLabelDescription variant="azureSubscriptionId" />,
              name: "azureSubscriptionId",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "azure",
              previewValue: cloudProvider === "azure" ? values.azureSubscriptionId : null,
            },
            {
              dataTestId: "azure-tenant-id-input",
              label: "Azure Tenant ID",
              subLabel: "Azure Tenant ID to use for the account",
              description: <CustomLabelDescription variant="azureTenantId" />,
              name: "azureTenantId",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "azure",
              previewValue: cloudProvider === "azure" ? values.azureTenantId : null,
            },
            {
              dataTestId: "oci-tenancy-id-input",
              label: "Tenancy OCID",
              subLabel: "OCI Tenancy OCID to use for the account",
              description: <CustomLabelDescription variant="ociTenancyId" />,
              name: "ociTenancyId",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "oci",
              previewValue: cloudProvider === "oci" ? values.ociTenancyId : null,
            },
            {
              dataTestId: "oci-domain-id-input",
              label: "Domain OCID",
              subLabel: "OCI Domain OCID to use for the account",
              description: <CustomLabelDescription variant="ociDomainId" />,
              name: "ociDomainId",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "oci",
              previewValue: cloudProvider === "oci" ? values.ociDomainId : null,
            },
            {
              dataTestId: "nebius-tenant-id-input",
              label: "Nebius Tenant ID",
              subLabel: "The Nebius tenant that will be verified against",
              name: "nebiusTenantId",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "nebius",
              previewValue: cloudProvider === "nebius" ? values.nebiusTenantId : null,
            },
            {
              dataTestId: "cluster-name-input",
              label: "Kubernetes Cluster Name",
              subLabel: "Name of the Kubernetes cluster to connect",
              name: "clusterName",
              type: "text",
              required: true,
              disabled: false,
              isHidden: values.cloudProvider !== "byoc-onprem",
              previewValue: cloudProvider === "byoc-onprem" ? values.clusterName : null,
            },
            {
              dataTestId: "cluster-description-input",
              label: "Kubernetes Cluster Description",
              subLabel: "Description for the Kubernetes cluster",
              name: "clusterDescription",
              type: "text",
              required: false,
              disabled: false,
              isHidden: values.cloudProvider !== "byoc-onprem",
              previewValue: cloudProvider === "byoc-onprem" ? values.clusterDescription : null,
            },
          ],
        },
      ],
    }),
    // All visible form fields depend on `values` (changes trigger full recomputation).
    // Other listed deps (isFetchingServiceOfferings, subscriptions, byoaServiceOfferings)
    // change infrequently and cover the remaining data dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isFetchingServiceOfferings, subscriptions, byoaServiceOfferings, values]
  );

  // ─── Summary card sections ─────────────────────────────────────────────────
  const summarySections = useMemo((): SummarySection[] => {
    const rp = getResultParams(clickedInstance);
    const selectedProvider = rp?.cloud_provider || values.cloudProvider;
    const accountIdentityItems =
      selectedProvider === "gcp"
        ? [
            {
              label: "GCP Project ID",
              value: rp?.gcp_project_id || values.gcpProjectId || undefined,
            },
            {
              label: "GCP Project Number",
              value: rp?.gcp_project_number || values.gcpProjectNumber || undefined,
            },
          ]
        : selectedProvider === "azure"
          ? [
              {
                label: "Azure Subscription ID",
                value: rp?.azure_subscription_id || values.azureSubscriptionId || undefined,
              },
              {
                label: "Azure Tenant ID",
                value: rp?.azure_tenant_id || values.azureTenantId || undefined,
              },
            ]
          : selectedProvider === "oci"
            ? [
                {
                  label: "Tenancy OCID",
                  value: rp?.oci_tenancy_id || values.ociTenancyId || undefined,
                },
                {
                  label: "Domain OCID",
                  value: rp?.oci_domain_id || values.ociDomainId || undefined,
                },
              ]
            : selectedProvider === "byoc-onprem"
              ? [
                  {
                    label: "Kubernetes Cluster Name",
                    value: rp?.cluster_name || values.clusterName || undefined,
                  },
                  ...(rp?.cluster_description || values.clusterDescription
                    ? [
                        {
                          label: "Cluster Description",
                          value: rp?.cluster_description || values.clusterDescription || undefined,
                        },
                      ]
                    : []),
                ]
              : selectedProvider === "nebius"
                ? [
                    {
                      label: "Nebius Tenant ID",
                      value: rp?.nebius_tenant_id || values.nebiusTenantId || undefined,
                    },
                  ]
                : [
                    {
                      label: "AWS Account ID",
                      value: rp?.aws_account_id || values.awsAccountId || undefined,
                    },
                  ];

    const standardItems = [
      {
        label: "Product Name",
        value: servicesObj[values.serviceId]?.serviceName || undefined,
      },
      {
        label: "Subscription Plan",
        value: serviceOfferingsObj[values.serviceId]?.[values.servicePlanId]?.productTierName || undefined,
      },
      {
        label: "Subscription",
        value: subscriptionsObj[values.subscriptionId]?.id || undefined,
      },
      {
        label: "Cloud Provider",
        value: values.cloudProvider
          ? cloudProviderLongLogoMap[values.cloudProvider as keyof typeof cloudProviderLongLogoMap]
          : undefined,
      },
      ...accountIdentityItems,
      // Private connectivity is only relevant once the user reaches Configure VPCs
      ...(currentStep === 2
        ? [
            {
              label: "Private Connectivity",
              value: privateConnectivityEnabled ? (
                <StatusChip size="small" label="Enabled" category="success" />
              ) : (
                <StatusChip size="small" label="Disabled" category="unknown" />
              ),
            },
          ]
        : []),
    ];

    const sections: SummarySection[] = [{ title: "Standard Information", items: standardItems }];

    // Add VPC configuration section on step 3
    if (currentStep === 2) {
      const vpcItems = [
        {
          label: "Creating new VPCs",
          value: (
            <StatusChip
              size="small"
              label={vpcValues.enableNewVpcs ? "Enabled" : "Disabled"}
              category={vpcValues.enableNewVpcs ? "success" : "unknown"}
            />
          ),
        },
        {
          label: "Enable existing VPCs",
          value: (
            <StatusChip
              size="small"
              label={vpcValues.bringOwnVpcs ? "Enabled" : "Disabled"}
              category={vpcValues.bringOwnVpcs ? "success" : "unknown"}
            />
          ),
        },
        {
          label: "Regions",
          value: vpcValues.selectedRegions.length > 0 ? `${vpcValues.selectedRegions.length} selected` : undefined,
        },
        {
          label: "Networks",
          value: vpcValues.selectedVpcIds.length > 0 ? `${vpcValues.selectedVpcIds.length} selected` : undefined,
        },
      ];
      sections.push({ title: "VPC Configuration", items: vpcItems });
    }

    return sections;
  }, [
    currentStep,
    values,
    clickedInstance,
    privateConnectivityEnabled,
    servicesObj,
    serviceOfferingsObj,
    subscriptionsObj,
    vpcValues,
  ]);

  const isBYOCOnpremCloud = values.cloudProvider === "byoc-onprem";
  const normalizedAccountConfigStatus = String(accountConfigStatus || "").toUpperCase();
  const isAccountConfigFailed = normalizedAccountConfigStatus === "FAILED";
  const isConfigureVpcsAllowed = normalizedAccountConfigStatus === "READY";
  const isNebiusAccountMissing = values.cloudProvider === "nebius" && !clickedInstance;
  const configureVpcsDisabledMessage = isNebiusAccountMissing
    ? "Fill in the bindings and verify them to create the cloud account."
    : "The instance is not ready. Configure VPCs is available when status is READY.";
  const cancelLabel =
    currentStep === 0 || isNebiusAccountMissing
      ? "Cancel"
      : currentStep === 1
        ? isAccountConfigFailed
          ? "Close"
          : "Do it later"
        : "Skip";
  const nextLabel =
    currentStep === 0 ? (isBYOCOnpremCloud ? "Create" : "Next") : currentStep === 2 ? "Configure" : "Next";
  const isNextLoading =
    (currentStep === 0 && createCloudAccountMutation.isPending) ||
    (currentStep === 2 && (isImporting || updateCloudAccountVpcMutation.isPending));

  // ─── Navigation ────────────────────────────────────────────────────────────
  const handleNext = () => {
    if (currentStep === 0 || isBYOCOnpremCloud) {
      // Submit form to create account
      formData.handleSubmit();
    } else if (currentStep === 1) {
      if (!isConfigureVpcsAllowed) return;
      setCurrentStep(2);
    } else {
      const accountSubscriptionId = clickedInstance?.subscriptionId as string | undefined;
      const accountSubscription = accountSubscriptionId ? subscriptionsObj[accountSubscriptionId] : undefined;
      const offering = accountSubscription
        ? serviceOfferingsObj[accountSubscription.serviceId]?.[accountSubscription.productTierId]
        : undefined;
      const resource = offering?.resourceParameters.find((item) =>
        item.resourceId.startsWith("r-injectedaccountconfig")
      );

      if (!clickedInstance?.id || !accountSubscriptionId || !offering || !resource) {
        snackbar.showError("Account configuration resource not found.");
        return;
      }

      updateCloudAccountVpcMutation.mutate({
        params: {
          path: {
            serviceProviderId: offering.serviceProviderId,
            serviceKey: offering.serviceURLKey,
            serviceAPIVersion: offering.serviceAPIVersion,
            serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
            serviceModelKey: offering.serviceModelURLKey,
            productTierKey: offering.productTierURLKey,
            resourceKey: resource.urlKey,
            id: clickedInstance.id,
          },
          query: { subscriptionId: accountSubscriptionId },
        },
        body: {
          requestParams: {
            allow_new_cloud_native_network_creation: vpcValues.enableNewVpcs,
          },
        },
      });
    }
  };

  // ─── Loading ───────────────────────────────────────────────────────────────
  if (isFetchingServiceOfferings) {
    return <LoadingSpinner />;
  }

  return (
    <div data-testid="cloud-account-wizard">
      {/* Stepper – hidden for private/OnPrem cloud accounts */}
      {!isBYOCOnpremCloud && (
        <Box sx={{ mb: "32px" }}>
          <WizardStepper
            currentStep={currentStep}
            failedStep={String(accountConfigStatus || "").toUpperCase() === "FAILED" ? 1 : undefined}
          />
        </Box>
      )}

      {/* Content grid: 5 cols left + 2 cols right */}
      <div className="grid grid-cols-7 items-start gap-8">
        {/* Left – step content */}
        <div className="col-span-5">
          {currentStep === 0 && (
            <form onSubmit={formData.handleSubmit} data-testid="add-new-account-form">
              <AddNewAccountStep formData={formData} formConfiguration={formConfiguration} formMode="create" />
            </form>
          )}

          {currentStep === 1 &&
            values.cloudProvider === "nebius" &&
            (clickedInstance && !accountConfigId ? (
              <CardWithTitle title="Bindings">
                {isAccountConfigFailed ? (
                  <Text size="small" weight="regular" color={colors.gray700}>
                    This cloud account could not be set up. Close this form, delete the cloud account and create it
                    again. If the issue persists, contact support.
                  </Text>
                ) : (
                  <Stack alignItems="center" gap="16px" py="40px">
                    <CircularProgress size={32} sx={{ marginLeft: 0 }} />
                    <Text size="small" weight="regular" color={colors.gray500}>
                      Setting up the cloud account. This usually takes a few minutes.
                    </Text>
                  </Stack>
                )}
              </CardWithTitle>
            ) : (
              <NebiusBindingsStep
                // Starts over once the account exists, so the typed bindings and their private keys are dropped.
                key={clickedInstance ? "created" : "new"}
                accountConfigId={accountConfigId}
                nebiusTenantId={values.nebiusTenantId}
                subscription={subscriptionsObj[values.subscriptionId]}
                onBindingsSaved={() => {
                  // The refresh starts over, so keep the account config ID it already returned.
                  setClickedInstance(
                    (prev) =>
                      prev && {
                        ...prev,
                        result_params: { ...getResultParams(prev), ...getResultParams(refreshedInstance) },
                      }
                  );
                  setNebiusBindingsSavedAt(Date.now());
                }}
                onCreateAccount={
                  clickedInstance
                    ? undefined
                    : async (bindings) => {
                        try {
                          await createCloudAccount(values, bindings);
                        } finally {
                          createCloudAccountMutation.reset();
                        }
                        setNebiusBindingsSavedAt(Date.now());
                      }
                }
              />
            ))}

          {currentStep === 1 && values.cloudProvider !== "nebius" && (
            <GrantAccessStep
              selectedAccountConfig={clickedInstance}
              cloudFormationTemplateUrl={cloudFormationTemplateUrl}
              gcpBootstrapShellCommand={gcpBootstrapShellCommand}
              azureBootstrapShellCommand={azureBootstrapShellCommand}
              accountInstructionDetails={accountInstructionDetails}
              isAccessPage={true}
              fetchClickedInstanceDetails={fetchClickedInstanceDetails}
              setClickedInstance={(updater) =>
                setClickedInstance((prev) => updater(prev) as ResourceInstance | undefined)
              }
            />
          )}

          {currentStep === 2 && (
            <ConfigureVPCsStep
              values={vpcValues}
              onChange={(patch) => setVpcValues((prev) => ({ ...prev, ...patch }))}
              availableRegions={availableRegions}
              availableVpcs={availableVpcs}
              isLoadingVpcs={isLoadingVpcs}
              isFetchingVPCs={isFetchingVPCs}
              onResync={handleResync}
              onImport={handleImport}
              onUnimport={handleUnimport}
              isImporting={isImporting}
              cloudProvider={values.cloudProvider}
              privateConnectivityEnabled={privateConnectivityEnabled}
              bringOwnVpcsLocked={bringOwnVpcsLocked}
              emptyStateMessage={emptyStateMessage}
            />
          )}
        </div>

        {/* Right – summary card */}
        <div className="col-span-2">
          <CloudAccountSummaryCard
            sections={summarySections}
            onDoItLater={onClose}
            onNext={handleNext}
            cancelLabel={cancelLabel}
            nextLabel={nextLabel}
            isNextLoading={isNextLoading}
            isNextDisabled={currentStep === 1 && !isConfigureVpcsAllowed}
            nextDisabledMessage={configureVpcsDisabledMessage}
          />
        </div>
      </div>

      {/* Private Kubernetes cluster setup dialog – shown after creating a private cloud account */}
      <SetupPrivateClusterDialog
        open={showPrivateClusterDialog}
        onClose={() => {
          setShowPrivateClusterDialog(false);
          onClose();
        }}
        instanceId={createdInstanceId}
        clusterName={formData.values.clusterName}
        offering={byoaServiceOfferingsObj[formData.values.serviceId]?.[formData.values.servicePlanId]}
        subscriptionId={formData.values.subscriptionId}
      />
    </div>
  );
};

export default CloudAccountWizard;
