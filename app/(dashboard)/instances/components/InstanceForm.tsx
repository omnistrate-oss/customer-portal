"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import useCustomNetworks from "app/(dashboard)/custom-networks/hooks/useCustomNetworks";
import { useFormik } from "formik";
import _, { cloneDeep } from "lodash";
import type { StringSchema } from "yup";
import * as yup from "yup";

import { $api } from "src/api/query";
import { productTierTypes } from "src/constants/servicePlan";
import useAvailabilityZone from "src/hooks/query/useAvailabilityZone";
import useResourcesInstanceIds from "src/hooks/useResourcesInstanceIds";
import useSnackbar from "src/hooks/useSnackbar";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { useProviderOrgDetails } from "src/providers/ProviderOrgDetailsProvider";
import { colors } from "src/themeConfig";
import { CloudProvider } from "src/types/common/enums";
import { ResourceInstance } from "src/types/resourceInstance";
import { APIEntity } from "src/types/serviceOffering";
import { isCloudAccountInstance } from "src/utils/access/byoaResource";
import { checkBYOADeploymentInstance, getResultParams } from "src/utils/instance";
import Button from "components/Button/Button";
import CardWithTitle from "components/Card/CardWithTitle";
import LoadingSpinnerSmall from "components/CircularProgress/CircularProgress";
import GridDynamicField from "components/DynamicForm/GridDynamicField";
import PreviewCard from "components/DynamicForm/PreviewCard";
import Form from "components/FormElementsv2/Form/Form";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import { Text } from "components/Typography/Typography";

import {
  type AccountConfigsById,
  getPendingUpdateAccountConfigIds,
  isCloudAccountDeploymentEligible,
} from "../cloudAccountEligibility";
import { REQUEST_PARAMS_FIELDS_TO_FILTER } from "../constants";
import useCustomerVersionSets from "../hooks/useCustomerVersionSets";
import useInstancesDescribe from "../hooks/useInstancesDescribe";
import useResources from "../hooks/useResources";
import useResourceSchema from "../hooks/useResourceSchema";
import {
  buildModifyRequestParams,
  getHiddenValueParamKeys,
  getModifyFieldError,
  isEmptyModifyValue,
} from "../modifyRequiredFields";
import {
  applyCustomDnsNormalization,
  filterSchemaByCloudProvider,
  getInitialValues,
  getSubscriptionDeploymentOffering,
  getSubscriptionDeploymentValues,
} from "../utils";
import { isExistingVpcSupported } from "../vpcCapabilities";

import {
  getDeploymentConfigurationFields,
  getNetworkConfigurationFields,
  getStandardInformationFields,
  NebiusRegionScope,
} from "./InstanceFormFields";

type ValidationSchema =
  | StringSchema<string | undefined>
  | StringSchema<string | null | undefined>
  | ReturnType<typeof yup.mixed>;

const InstanceForm = ({
  formMode,
  instances,
  selectedInstance,
  refetchInstances,
  setOverlayType,
  setIsOverlayOpen,
  setCreateInstanceModalData,
  setSelectedRows,
}) => {
  const snackbar = useSnackbar();
  const { orgName } = useProviderOrgDetails();

  // Number inputs the browser reports as malformed (for example "1e"); their value reads as "" so the form can't tell.
  const [badNumberKeys] = useState(() => new Set<string>());

  // Forget malformed-number state when the form closes or switches to another instance.
  useEffect(() => {
    badNumberKeys.clear();
    return () => badNumberKeys.clear();
  }, [badNumberKeys, selectedInstance?.id]);

  // State for validation schema
  const [validationSchema, setValidationSchema] = useState(() =>
    yup.object({
      serviceId: yup.string().required("Product is required"),
      servicePlanId: yup.string().required("A plan with a valid subscription is required"),
      subscriptionId: yup.string().required("Subscription is required"),
      resourceId: yup.string().required("Resource is required"),
      customTags: yup.array().of(
        yup.object().shape({
          key: yup.string().required("Name is required"),
          value: yup.string().required("Value is required"),
        })
      ),
      // requestParams validation will be added dynamically
    })
  );

  const {
    subscriptions,
    serviceOfferings,
    serviceOfferingsObj,
    servicesObj,
    isFetchingServiceOfferings,
    subscriptionsObj,
    isFetchingSubscriptions,
  } = useGlobalData();

  const nonCloudAccountInstances = useMemo(() => {
    return instances.filter((instance) => !isCloudAccountInstance(instance));
  }, [instances]);

  const createInstanceMutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}",
    {
      onSuccess: async (response) => {
        const instanceId = response?.id;
        const isBYOARequest = Boolean(
          (formData.values.requestParams as Record<string, any>)?.cloud_provider_account_config_id
        );

        setIsOverlayOpen(false);
        formData.resetForm();

        let isBYOAInstance = isBYOARequest;
        let isFirstInstanceInRegion = false;
        let lifecycleStatus = "DEPLOYING";

        try {
          const instancesQueryResponse = await refetchInstances();

          const instances: ResourceInstance[] = instancesQueryResponse?.data || [];
          const createdInstance = instances.find((instance) => instance.id === instanceId);

          if (createdInstance) {
            lifecycleStatus = createdInstance?.status || "DEPLOYING";
            isBYOAInstance = checkBYOADeploymentInstance(createdInstance);
            if (isBYOAInstance) {
              isFirstInstanceInRegion =
                instances.filter((instance) => {
                  const isBYOAInstance = checkBYOADeploymentInstance(instance);
                  if (!isBYOAInstance) return false;
                  const instanceAccountId =
                    instance?.awsAccountID ||
                    instance?.gcpProjectID ||
                    instance?.azureSubscriptionID ||
                    instance?.ociTenancyID ||
                    instance?.nebiusTenantID;
                  const createdInstanceAccountId =
                    createdInstance?.awsAccountID ||
                    createdInstance?.gcpProjectID ||
                    createdInstance?.azureSubscriptionID ||
                    createdInstance?.ociTenancyID ||
                    createdInstance?.nebiusTenantID;

                  const isFromSameAccount =
                    instanceAccountId && createdInstanceAccountId && instanceAccountId === createdInstanceAccountId;
                  const isFromSameRegion = instance.region === createdInstance.region;

                  return isFromSameAccount && isFromSameRegion;
                }).length === 1;
            }
          }
        } catch {}

        if (!isBYOAInstance) {
          snackbar.showSuccess("Instance created successfully");
        }

        setCreateInstanceModalData({
          isCustomDNS: (formData.values.requestParams as Record<string, any>)?.custom_dns_configuration,
          instanceId: response?.id as string,
          isFirstInstanceInRegion: isFirstInstanceInRegion,
          lifecycleStatus: lifecycleStatus as string,
        });

        // Show the Create Instance Dialog
        setIsOverlayOpen(true);
        setOverlayType("create-instance-dialog");
      },
    }
  );

  const updateInstanceMutation = $api.useMutation(
    "patch",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}",
    {
      onSuccess: () => {
        refetchInstances();
        formData.resetForm();
        snackbar.showSuccess("Updated Deployment Instance");
        setIsOverlayOpen(false);
        setSelectedRows([]);
      },
    }
  );

  // Memoize initialValues so that subscriptions list changes (e.g. after subscribing)
  // don't cause formik to reinitialize and wipe out requestParams defaults
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialValues = useMemo(
    () =>
      getInitialValues(
        selectedInstance,
        subscriptions,
        serviceOfferingsObj,
        serviceOfferings,
        nonCloudAccountInstances,
        [] // Will be updated later when customerVersionSets loads
      ),
    // Only recompute when the selected instance changes (modify mode) or on first mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedInstance?.id]
  );

  const rawFormData = useFormik({
    initialValues,
    enableReinitialize: true,
    validationSchema: validationSchema,
    validateOnBlur: true,
    validateOnChange: true,
    onSubmit: async (submittedValues) => {
      const subscription = subscriptionsObj[submittedValues.subscriptionId];
      const values =
        formMode === "create" && subscription?.allowedDeploymentLocations?.length
          ? getSubscriptionDeploymentValues(
              submittedValues,
              getSubscriptionDeploymentOffering(
                serviceOfferingsObj[submittedValues.serviceId]?.[submittedValues.servicePlanId],
                subscription
              )
            )
          : submittedValues;
      const offering = serviceOfferingsObj[values.serviceId]?.[values.servicePlanId];

      // Determine if we should use version set resources or service offering resources
      // Check for VERSION_SET_OVERRIDE feature with CUSTOMER scope in productTierFeatures
      const allowCustomerVersionOverride =
        offering?.productTierFeatures?.some(
          (feature) => feature.feature === "VERSION_SET_OVERRIDE" && feature.scope === "CUSTOMER"
        ) || false;

      let resourceKey = "";

      if (allowCustomerVersionOverride && values.productTierVersion) {
        // Get resource from the selected version set
        const selectedVersionSet = customerVersionSets.find(
          (versionSet) => versionSet.version === values.productTierVersion
        );
        const selectedVersionSetResource = selectedVersionSet?.resources?.find(
          (resource) => resource.id === values.resourceId
        );
        // For version set resources, use the resource id as the key
        resourceKey = selectedVersionSetResource?.urlKey || "";
      } else {
        // Get resource from service offering
        const selectedOfferingResource = offering?.resourceParameters.find(
          (resource) => resource.resourceId === values.resourceId
        );
        // For service offering resources, use the urlKey
        resourceKey = selectedOfferingResource?.urlKey || "";
      }

      const data: any = {
        ...cloneDeep(values),
      };

      // Trim string values in requestParams (excluding password-type fields)
      if (data.requestParams && typeof data.requestParams === "object") {
        // eslint-disable-next-line no-use-before-define
        const allSchemaParams = resourceSchemaData?.apis?.flatMap((api) => api.inputParameters || []) || [];
        for (const key in data.requestParams) {
          if (typeof data.requestParams[key] === "string") {
            const schemaParam = allSchemaParams.find((p) => p.key === key);
            if (!schemaParam || schemaParam.type?.toLowerCase() !== "password") {
              data.requestParams[key] = data.requestParams[key].trim();
            }
          }
        }
      }

      // Trim customTags key/value
      if (Array.isArray(data.customTags)) {
        data.customTags = data.customTags.map((tag: { key: string; value: string }) => ({
          ...tag,
          key: typeof tag.key === "string" ? tag.key.trim() : tag.key,
          value: typeof tag.value === "string" ? tag.value.trim() : tag.value,
        }));
      }

      // Remove productTierVersion if allowCustomerVersionOverride is false or if we're not creating
      if (!allowCustomerVersionOverride || formMode !== "create") {
        delete data.productTierVersion;
      }

      const createSchema =
        // eslint-disable-next-line no-use-before-define
        resourceSchemaData?.apis?.find((api) => api.verb === "CREATE")?.inputParameters || [];

      const updateSchema =
        // eslint-disable-next-line no-use-before-define
        resourceSchemaData?.apis?.find((api) => api.verb === "UPDATE")?.inputParameters || [];

      const schema = formMode === "create" ? createSchema : updateSchema;
      const filterSchema = filterSchemaByCloudProvider(schema, data.cloudProvider);
      const inputParametersObj = filterSchema.reduce((acc: any, param: any) => {
        acc[param.key] = param;
        return acc;
      }, {});

      if (formMode === "create") {
        let isTypeError = false;
        Object.keys(data.requestParams).forEach((key) => {
          const result = filterSchema.find((schemaParam) => {
            return schemaParam.key === key;
          });

          switch (result?.type?.toLowerCase()) {
            case "number":
              data.requestParams[key] = Number(data.requestParams[key]);
              break;
            case "float64":
              const output = Number(data.requestParams[key]);
              if (!Number.isNaN(output)) {
                data.requestParams[key] = Number(data.requestParams[key]);
              } else {
                snackbar.showError(`Invalid data in ${key}`);
                isTypeError = true;
              }
              break;
            case "boolean":
              if (data.requestParams[key] === "true") data.requestParams[key] = true;
              else data.requestParams[key] = false;
              break;
            case "any":
              // Ensure ANY type fields are always sent as strings
              if (data.requestParams[key] !== undefined && data.requestParams[key] !== null) {
                if (typeof data.requestParams[key] !== "string") {
                  try {
                    data.requestParams[key] = JSON.stringify(data.requestParams[key]);
                  } catch {
                    // If stringification fails, convert to empty string
                    data.requestParams[key] = "";
                  }
                }
              }
              break;
          }
        });
        // Remove Empty Fields from data.requestParams

        for (const key in data.requestParams) {
          if (
            REQUEST_PARAMS_FIELDS_TO_FILTER.includes(key) &&
            (data.requestParams[key] === "" || data.requestParams[key] === null)
          ) {
            delete data.requestParams[key];
          }
        }

        // Remove cloud_provider_native_network_id if cloudProvider is gcp or azure
        if (data.cloudProvider === "gcp" || data.cloudProvider === "azure") {
          delete data.requestParams.cloud_provider_native_network_id;
        }

        const selectedCloudAccountInstance = instances.find(
          (instance) => instance.id === data.requestParams.cloud_provider_account_config_id
        );
        const allowNewCloudNativeNetworkCreation =
          !selectedCloudAccountInstance ||
          getResultParams(selectedCloudAccountInstance).allow_new_cloud_native_network_creation !== false;

        if (data.requestParams._vpcType !== "choose_existing" && !allowNewCloudNativeNetworkCreation) {
          return snackbar.showError("Creating new VPCs is not allowed for the selected cloud account config");
        }

        // Remove internal _vpcType field and send the selected existing VPC using the deployment API field.
        // Only applies when the VPC chooser is in play — otherwise the legacy
        // cloud_provider_native_network_id input is the source of truth and must pass through.
        if (data.requestParams._vpcType === "choose_existing") {
          if (!data.requestParams.cloudNativeNetworkId) {
            return snackbar.showError("VPC is required");
          }

          data.requestParams.cloud_provider_native_network_id = data.requestParams.cloudNativeNetworkId;
          delete data.requestParams.cloudNativeNetworkId;
        } else if (data.requestParams._vpcType) {
          delete data.requestParams.cloudNativeNetworkId;
        }
        delete data.requestParams._vpcType;

        // Check for Required Fields
        const requiredFields = filterSchema
          .filter((field) => !["cloud_provider", "region"].includes(field.key))
          .filter((schemaParam) => schemaParam.required);

        data.cloud_provider = data.cloudProvider;
        data.custom_network_id = data.requestParams.custom_network_id;

        // For ON_PREM offerings: copy onprem_platform from root level to requestParams,
        // and remove cloud_provider/cloudProvider since they're not relevant for on-prem
        const isOnPremSubmission = offering?.serviceModelType === "ON_PREM" && inputParametersObj["onprem_platform"];
        if (isOnPremSubmission) {
          if (data.onprem_platform) {
            data.requestParams.onprem_platform = data.onprem_platform;
          }
          delete data.cloud_provider;
          delete data.cloudProvider;
          delete data.region;
        } else {
          delete data.requestParams.onprem_platform;
        }

        const networkTypeFieldExists =
          inputParametersObj["cloud_provider"] &&
          offering?.productTierType !== productTierTypes.OMNISTRATE_MULTI_TENANCY &&
          offering?.supportsPublicNetwork;

        if (!data.network_type) {
          delete data.network_type;
        }

        if (!data.cloudProvider && inputParametersObj["cloud_provider"]) {
          return snackbar.showError("Cloud Provider is required");
        } else if (!data.region && inputParametersObj["region"]) {
          return snackbar.showError("Region is required");
        } else if (!data.network_type && networkTypeFieldExists) {
          return snackbar.showError("Network Type is required");
        }

        if (inputParametersObj["custom_dns_configuration"]) {
          applyCustomDnsNormalization(data.requestParams, resourceKey);
        }

        for (const field of requiredFields) {
          if (field.key === "custom_dns_configuration") {
            const customDnsConfiguration = data.requestParams.custom_dns_configuration;
            const hasCustomDnsValue =
              customDnsConfiguration &&
              typeof customDnsConfiguration === "object" &&
              !Array.isArray(customDnsConfiguration) &&
              Object.values(customDnsConfiguration).some((value) => typeof value === "string" && value.trim());

            if (field.required && !hasCustomDnsValue) {
              snackbar.showError(`${field.displayName || field.key} is required`);
              return;
            }

            continue;
          }

          if (data.requestParams[field.key] === undefined || (field.required && data.requestParams[field.key] === "")) {
            snackbar.showError(`${field.displayName || field.key} is required`);
            return;
          }
        }

        if (!isTypeError) {
          createInstanceMutation.mutate({
            params: {
              path: {
                serviceProviderId: offering?.serviceProviderId,
                serviceKey: offering?.serviceURLKey,
                serviceAPIVersion: offering?.serviceAPIVersion,
                serviceEnvironmentKey: offering?.serviceEnvironmentURLKey,
                serviceModelKey: offering?.serviceModelURLKey,
                productTierKey: offering?.productTierURLKey,
                resourceKey: resourceKey,
              },
              query: {
                subscriptionId: values.subscriptionId,
              },
            },

            body: data,
          });
        }
      } else {
        // Only send the fields that have changed
        const oldResultParams = getResultParams(selectedInstance);
        const requestParams = buildModifyRequestParams(data.requestParams, oldResultParams, schema);

        data.requestParams = requestParams;
        delete data.requestParams.network_type;
        delete data.requestParams.custom_network_id;
        delete data.requestParams.custom_availability_zone;

        // Include customTags if they have changed
        const oldCustomTags = selectedInstance?.customTags || [];
        const newCustomTags = data.customTags || [];

        let hasCustomTagsChanged = false;
        if (!_.isEqual(oldCustomTags, newCustomTags)) {
          data.customTags = newCustomTags.filter((tag) => tag.key && tag.value);
          hasCustomTagsChanged = true;
        }

        if (
          !Object.keys(requestParams).length &&
          data.network_type === selectedInstance?.network_type &&
          !hasCustomTagsChanged
        ) {
          return snackbar.showError("Please update at least one field before submitting");
        }

        let isTypeError = false;

        // The form's inline validation catches malformed numbers first; this is the last line of defence.
        Object.keys(data.requestParams).forEach((key) => {
          const result = schema.find((schemaParam) => schemaParam.key === key);
          if (result?.type?.toLowerCase() === "float64" && typeof data.requestParams[key] === "string") {
            snackbar.showError(`Invalid data in ${key}`);
            isTypeError = true;
          }
        });

        // Remove Empty Fields from data.requestParams
        for (const key in data.requestParams) {
          if (
            REQUEST_PARAMS_FIELDS_TO_FILTER.includes(key) &&
            (data.requestParams[key] === "" || data.requestParams[key] === null)
          ) {
            delete data.requestParams[key];
          }
        }

        if (inputParametersObj["custom_dns_configuration"]) {
          applyCustomDnsNormalization(data.requestParams, resourceKey);
        }

        if (!isTypeError) {
          updateInstanceMutation.mutate({
            params: {
              path: {
                serviceProviderId: offering?.serviceProviderId,
                serviceKey: offering?.serviceURLKey,
                serviceAPIVersion: offering?.serviceAPIVersion,
                serviceEnvironmentKey: offering?.serviceEnvironmentURLKey,
                serviceModelKey: offering?.serviceModelURLKey,
                productTierKey: offering?.productTierURLKey,
                resourceKey: resourceKey,
                id: selectedInstance?.id,
              },
              query: {
                subscriptionId: values.subscriptionId,
              },
            },
            body: data,
          });
        }
      }
    },
  });

  const subscription = subscriptionsObj[rawFormData.values.subscriptionId];
  const planOffering = serviceOfferingsObj[rawFormData.values.serviceId]?.[rawFormData.values.servicePlanId];
  const offering = useMemo(
    () => (formMode === "create" ? getSubscriptionDeploymentOffering(planOffering, subscription) : planOffering),
    [formMode, planOffering, subscription]
  );
  const deploymentValues = useMemo(
    () =>
      formMode === "create" && subscription?.allowedDeploymentLocations?.length
        ? getSubscriptionDeploymentValues(rawFormData.values, offering)
        : rawFormData.values,
    [formMode, subscription, rawFormData.values, offering]
  );
  const formData = {
    ...rawFormData,
    values: deploymentValues,
  };
  const { values } = formData;

  const { validateForm } = rawFormData;
  const handleBadNumberInput = useCallback(
    (key: string, isBad: boolean) => {
      if (badNumberKeys.has(key) === isBad) return;
      if (isBad) badNumberKeys.add(key);
      else badNumberKeys.delete(key);
      // The form value may not change (for example "1e" then "1e5" keeps reading as ""), so re-validate explicitly.
      queueMicrotask(() => validateForm());
    },
    [badNumberKeys, validateForm]
  );
  const deploymentOfferingsObj = useMemo(
    () =>
      offering
        ? {
            ...serviceOfferingsObj,
            [rawFormData.values.serviceId]: {
              ...serviceOfferingsObj[rawFormData.values.serviceId],
              [rawFormData.values.servicePlanId]: offering,
            },
          }
        : serviceOfferingsObj,
    [offering, serviceOfferingsObj, rawFormData.values.serviceId, rawFormData.values.servicePlanId]
  );

  const { data: customNetworks = [], isFetching: isFetchingCustomNetworks } = useCustomNetworks({
    enabled: (values.requestParams as Record<string, any>)?.custom_network_id !== undefined, // Fetch only if custom_network_id is present
    refetchOnWindowFocus: true, // User can create a custom network and come back to this tab
  });

  const allowCustomerVersionOverride =
    offering?.productTierFeatures?.some(
      (feature) => feature.feature === "VERSION_SET_OVERRIDE" && feature.scope === "CUSTOMER"
    ) || false;

  //fetch product tier versions
  const { data: customerVersionSets = [], isFetching: isFetchingVersionSets } = useCustomerVersionSets(
    {
      serviceId: values.serviceId,
      productTierId: values.servicePlanId,
    },
    {
      // Only fetch customer version sets if the offering supports VERSION_SET_OVERRIDE feature
      enabled: allowCustomerVersionOverride && !!values.serviceId && !!values.servicePlanId,
    }
  );

  const { data: resourceSchemaData, isFetching: isFetchingResourceSchema } = useResourceSchema(
    {
      serviceId: values.serviceId,
      resourceId: selectedInstance?.resourceID || values.resourceId,
      instanceId: selectedInstance?.id,
      productTierId: allowCustomerVersionOverride ? values.servicePlanId : "",
      productTierVersion: allowCustomerVersionOverride ? values.productTierVersion : "",
    },
    {
      enabled: formMode === "modify" ? Boolean((values as any)?.id) : true, // Fetch resource schema only when serviceId and resourceId are available
    }
  );

  const { data: resources = [] } = useResources({
    serviceId: values.serviceId,
    productTierId: values.servicePlanId,
    productTierVersion: allowCustomerVersionOverride ? values.productTierVersion : "",
  });

  const resourceCreateSchema = resourceSchemaData?.apis?.find((api) => api.verb === "CREATE") as APIEntity;
  const resourceModifySchema = resourceSchemaData?.apis?.find((api) => api.verb === "UPDATE") as APIEntity;

  const requestParamsCreateValidationSchema = useMemo(() => {
    const inputParams = filterSchemaByCloudProvider(
      resourceCreateSchema?.inputParameters || [],
      formData.values.cloudProvider
    ).filter((param) => !REQUEST_PARAMS_FIELDS_TO_FILTER.includes(param.key));

    // Create validation rules for requestParams
    const requestParamsValidation: Record<string, ValidationSchema> = {};

    inputParams.forEach((param) => {
      if (param.custom === true && param.type?.toUpperCase() === "ANY") {
        // Add JSON validation for ANY type fields
        const fieldValidation = yup.mixed().test("json-validation", "Invalid JSON format", function (value) {
          if (!value) return true; // Empty values handled by required validation

          // If it's already an object or array (from API default), it's valid
          if (typeof value === "object") return true;

          // If it's a string, validate JSON syntax
          if (typeof value === "string") {
            if (value.trim() === "") return true;
            try {
              JSON.parse(value);
              return true;
            } catch {
              return false;
            }
          }

          return true;
        });
        requestParamsValidation[param.key] = fieldValidation;
      } else if (param.custom === true && ["STRING", "PASSWORD", "SECRET"].includes(param.type?.toUpperCase())) {
        // Only add regex validation if regex is defined and not empty
        if (param.regex && param.regex.trim()) {
          // Test if the regex pattern is valid before adding validation
          let isValidRegex = false;
          try {
            new RegExp(param.regex);
            isValidRegex = true;
          } catch (error) {
            console.warn(`Invalid regex pattern for parameter '${param.key}':`, param.regex, error);
            isValidRegex = false;
          }

          if (isValidRegex) {
            let fieldValidation: ValidationSchema = yup
              .string()
              .test("regex-validation", `Value does not match the required pattern: ${param.regex}`, function (value) {
                if (!value) return true; // Empty values handled by required validation

                const regex = new RegExp(param.regex as string);

                // Handle array values (for multi-select fields)
                if (Array.isArray(value)) {
                  if (value.length === 0) return true;
                  return value.every((item) => !item || regex.test(item));
                }

                if (value && typeof value === "object") {
                  return Object.values(value as Record<string, unknown>).every(
                    (item) => !item || regex.test(String(item))
                  );
                }

                // Handle single values
                return regex.test(value);
              });

            // Add nullable() if parameter has options
            if (param.options) {
              fieldValidation = fieldValidation.nullable();
            }

            requestParamsValidation[param.key] = fieldValidation;
          }
        }
      }
    });

    // Required fields show an inline error instead of only a snackbar on submit. `0` and `false` are values.
    // Skip the parameters that are validated or rendered elsewhere.
    inputParams.forEach((param) => {
      if (param.key === "custom_dns_configuration" || param.key === "cloud_provider_account_config_id") return;
      const isNumber = ["number", "float64"].includes(param.type?.toLowerCase() ?? "");
      if (!param.required && !isNumber) return;
      const base = (requestParamsValidation[param.key] ?? yup.mixed()) as ReturnType<typeof yup.mixed>;
      requestParamsValidation[param.key] = base.test("create-field-error", function (value) {
        const isTrimmed =
          typeof value === "string" && !["password", "secret"].includes(param.type?.toLowerCase() ?? "");
        const current = isTrimmed ? value.trim() : value;
        if (isNumber && !isEmptyModifyValue(current) && Number.isNaN(Number(current))) {
          return this.createError({ message: "Enter a valid number" });
        }
        // `[]` and `{}` are valid JSON values, so only a missing or blank value counts as empty for those types.
        const isJsonType = ["any", "json"].includes(param.type?.toLowerCase() ?? "");
        const isEmpty = isJsonType
          ? current === undefined || current === null || current === ""
          : isEmptyModifyValue(current);
        if (param.required && isEmpty) {
          return this.createError({ message: `${param.displayName || param.key} is required` });
        }
        return true;
      });
    });

    return yup.object().shape(requestParamsValidation);
  }, [resourceSchemaData, formData.values.cloudProvider]);

  const requestParamsModifyValidationSchema = useMemo(() => {
    const inputParams = filterSchemaByCloudProvider(
      resourceModifySchema?.inputParameters || [],
      formData.values.cloudProvider
    ).filter((param) => !REQUEST_PARAMS_FIELDS_TO_FILTER.includes(param.key));

    // Create validation rules for requestParams
    const requestParamsValidation: Record<string, ValidationSchema> = {};

    inputParams.forEach((param) => {
      if (param.custom === true && param.modifiable === true && param.type?.toUpperCase() === "ANY") {
        // Add JSON validation for ANY type fields
        const fieldValidation = yup.mixed().test("json-validation", "Invalid JSON format", function (value) {
          if (!value) return true; // Empty values handled by required validation

          // If it's already an object or array (from API default), it's valid
          if (typeof value === "object") return true;

          // If it's a string, validate JSON syntax
          if (typeof value === "string") {
            if (value.trim() === "") return true;
            try {
              JSON.parse(value);
              return true;
            } catch {
              return false;
            }
          }

          return true;
        });
        requestParamsValidation[param.key] = fieldValidation;
      } else if (
        param.custom === true &&
        param.modifiable === true &&
        ["STRING", "PASSWORD", "SECRET"].includes(param.type?.toUpperCase())
      ) {
        // Only add regex validation if regex is defined and not empty
        if (param.regex && param.regex.trim()) {
          // Test if the regex pattern is valid before adding validation
          let isValidRegex = false;
          try {
            new RegExp(param.regex);
            isValidRegex = true;
          } catch (error) {
            console.warn(`Invalid regex pattern for parameter '${param.key}':`, param.regex, error);
            isValidRegex = false;
          }

          if (isValidRegex) {
            let fieldValidation: ValidationSchema = yup
              .string()
              .test("regex-validation", `Value does not match the required pattern: ${param.regex}`, function (value) {
                if (!value) return true; // Empty values handled by required validation

                const regex = new RegExp(param.regex as string);

                // Handle array values (for multi-select fields)
                if (Array.isArray(value)) {
                  if (value.length === 0) return true;
                  return value.every((item) => !item || regex.test(item));
                }

                if (value && typeof value === "object") {
                  return Object.values(value as Record<string, unknown>).every(
                    (item) => !item || regex.test(String(item))
                  );
                }

                // Handle single values
                return regex.test(value);
              });

            // Add nullable() if parameter has options
            if (param.options) {
              fieldValidation = fieldValidation.nullable();
            }

            requestParamsValidation[param.key] = fieldValidation;
          }
        }
      }
    });

    // Clearing a required field that has a value is blocked inline; a required field that never had one can stay empty.
    // Applies to every field the form lets the user edit, custom or not; fields rendered disabled are skipped.
    const previousValues = getResultParams(selectedInstance);
    inputParams.forEach((param) => {
      if (param.custom && !param.modifiable) return;
      const base = (requestParamsValidation[param.key] ?? yup.mixed()) as ReturnType<typeof yup.mixed>;
      requestParamsValidation[param.key] = base.test("modify-field-error", function (value) {
        const isTrimmed =
          typeof value === "string" && !["password", "secret"].includes(param.type?.toLowerCase() ?? "");
        const message = getModifyFieldError(
          param,
          isTrimmed ? value.trim() : value,
          previousValues[param.key],
          badNumberKeys.has(param.key)
        );
        return message ? this.createError({ message }) : true;
      });
    });

    return yup.object().shape(requestParamsValidation);
  }, [resourceSchemaData, formData.values.cloudProvider, selectedInstance, badNumberKeys]);

  // Check if the current offering is on-prem (has onprem_platform in input params)
  const isOnPremOffering = Boolean(
    offering?.serviceModelType === "ON_PREM" &&
      resourceCreateSchema?.inputParameters?.some((field) => field.key === "onprem_platform")
  );

  // Update validation schema when requestParams validation changes
  useEffect(() => {
    const baseFields = {
      serviceId: yup.string().required("Product is required"),
      servicePlanId: yup.string().required("A plan with a valid subscription is required"),
      subscriptionId: yup.string().required("Subscription is required"),
      resourceId: yup.string().required("Resource is required"),
      customTags: yup.array().of(
        yup.object().shape({
          key: yup.string().required("Name is required"),
          value: yup.string().required("Value is required"),
        })
      ),
      // Add onprem_platform as required only for on-prem offerings
      ...(isOnPremOffering && {
        onprem_platform: yup.string().required("Kubernetes Distribution is required"),
      }),
    };

    if (formMode === "modify" && selectedInstance) {
      const newValidationSchema = yup.object({
        ...baseFields,
        requestParams: requestParamsModifyValidationSchema,
      });
      setValidationSchema(newValidationSchema);
    } else {
      const newValidationSchema = yup.object({
        ...baseFields,
        requestParams: requestParamsCreateValidationSchema,
      });
      setValidationSchema(newValidationSchema);
    }
  }, [
    requestParamsCreateValidationSchema,
    requestParamsModifyValidationSchema,
    formMode,
    selectedInstance,
    isOnPremOffering,
  ]);

  const { data: customAvailabilityZoneData, isLoading: isFetchingCustomAvailabilityZones } = useAvailabilityZone({
    regionCode: values.region,
    cloudProviderName: values.cloudProvider as CloudProvider,
    hasCustomAvailabilityZoneField:
      (values.requestParams as Record<string, any>)?.custom_availability_zone !== undefined,
  });

  const { isFetching: isFetchingResourceInstanceIds, data: resourceIdInstancesHashMap = {} } = useResourcesInstanceIds(
    offering?.serviceProviderId,
    offering?.serviceURLKey,
    offering?.serviceAPIVersion,
    offering?.serviceEnvironmentURLKey,
    offering?.serviceModelURLKey,
    offering?.productTierURLKey,
    offering?.resourceParameters,
    subscriptionsObj[values.subscriptionId]?.productTierId === values.servicePlanId && values.subscriptionId
  );

  // Sets the Default Values for the Request Parameters
  useEffect(() => {
    const inputParameters = filterSchemaByCloudProvider(
      resourceCreateSchema?.inputParameters || [],
      formData.values.cloudProvider
    );

    const defaultValues = inputParameters.reduce((acc: any, param: any) => {
      // `0` and `false` are real defaults; only a missing default becomes an empty field.
      acc[param.key] = param.defaultValue ?? "";
      return acc;
    }, {});

    if (inputParameters.length && formMode === "create") {
      formData.setValues((prev) => ({
        ...prev,
        requestParams: defaultValues,
      }));

      const isMultiTenancy = offering?.productTierType === productTierTypes.OMNISTRATE_MULTI_TENANCY;

      const networkTypeFieldExists =
        inputParameters.find((param) => param.key === "cloud_provider") &&
        !isMultiTenancy &&
        offering?.supportsPublicNetwork;

      if (networkTypeFieldExists) {
        formData.setFieldValue("network_type", "PUBLIC");
      } else {
        formData.setFieldValue("network_type", "");
      }
    }
  }, [resourceCreateSchema, formMode, offering, formData.values.cloudProvider]);

  const customAvailabilityZones = useMemo(() => {
    return [...customAvailabilityZoneData].sort(function (a, b) {
      if (a.code < b.code) return -1;
      else if (a.code > b.code) {
        return 1;
      }
      return -1;
    });
  }, [customAvailabilityZoneData]);

  const providerCloudAccountInstances = useMemo(
    () =>
      instances
        .filter((instance) => isCloudAccountInstance(instance))
        .filter((instance) => {
          const resultParams = getResultParams(instance);
          if (resultParams?.gcp_project_id) {
            return values.cloudProvider === "gcp";
          } else if (resultParams?.aws_account_id) {
            return values.cloudProvider === "aws";
          } else if (resultParams?.azure_subscription_id) {
            return values.cloudProvider === "azure";
          } else if (resultParams?.oci_tenancy_id) {
            return values.cloudProvider === "oci";
          } else if (resultParams?.nebius_tenant_id) {
            return values.cloudProvider === "nebius";
          } else if (resultParams?.cluster_name) {
            return values.cloudProvider === "byoc-onprem";
          }
          return false;
        }),
    [instances, values.cloudProvider]
  );

  // Scoped like the dropdown's menu items: the selected cloud provider's accounts in the selected Subscription.
  const pendingUpdateAccountConfigIds = useMemo(
    () =>
      getPendingUpdateAccountConfigIds(
        providerCloudAccountInstances.filter((instance) => instance.subscriptionId === values.subscriptionId)
      ),
    [providerCloudAccountInstances, values.subscriptionId]
  );

  // Each PENDING_UPDATE account configuration is read once per form open: no polling or
  // refetch on focus. GovernanceControlsTab polls the same query key and keeps it cached, so
  // refetchOnMount "always" makes every form open check readiness again instead of reusing it.
  // isAccountConfigReadinessPending shows the field's spinner while any check loads.
  const { accountConfigsById, isAccountConfigReadinessPending } = useQueries({
    queries: pendingUpdateAccountConfigIds.map((id) =>
      $api.queryOptions(
        "get",
        "/2022-09-01-00/accountconfig/{id}",
        { params: { path: { id } }, headers: { "x-ignore-global-error": true } },
        { staleTime: Infinity, refetchOnMount: "always", retry: false, refetchOnWindowFocus: false }
      )
    ),
    combine: (results): { accountConfigsById: AccountConfigsById; isAccountConfigReadinessPending: boolean } => ({
      accountConfigsById: Object.fromEntries(
        results.flatMap((result, index) =>
          result.isSuccess ? [[pendingUpdateAccountConfigIds[index], result.data] as const] : []
        )
      ),
      isAccountConfigReadinessPending: results.some((result) => result.isFetching),
    }),
  });

  const cloudAccountInstances = useMemo(
    () =>
      providerCloudAccountInstances
        .filter((instance) => isCloudAccountDeploymentEligible(instance, accountConfigsById))
        .map((instance) => {
          const resultParams = getResultParams(instance);
          return {
            ...instance,
            label: resultParams?.cluster_name
              ? `${instance.id} (Cluster Name - ${resultParams?.cluster_name})`
              : resultParams?.gcp_project_id
                ? `${instance.id} (Project ID - ${resultParams?.gcp_project_id})`
                : resultParams?.aws_account_id
                  ? `${instance.id} (Account ID - ${resultParams?.aws_account_id})`
                  : resultParams?.oci_tenancy_id
                    ? `${instance.id} (Tenancy ID - ${resultParams?.oci_tenancy_id})`
                    : resultParams?.nebius_tenant_id
                      ? `${instance.id} (Tenant ID - ${resultParams?.nebius_tenant_id})`
                      : `${instance.id} (Subscription ID - ${resultParams?.azure_subscription_id})`,
          };
        }),
    [accountConfigsById, providerCloudAccountInstances]
  );

  const selectedCloudAccountInstanceId = (values.requestParams as Record<string, any>)
    ?.cloud_provider_account_config_id;
  const selectedCloudAccountInstance = cloudAccountInstances.find(
    (config) => config.id === selectedCloudAccountInstanceId
  );
  const selectedCloudAccountSubscription = selectedCloudAccountInstance
    ? subscriptionsObj[selectedCloudAccountInstance.subscriptionId as string]
    : undefined;
  const selectedCloudAccountOffering = selectedCloudAccountSubscription
    ? serviceOfferingsObj[selectedCloudAccountSubscription.serviceId]?.[selectedCloudAccountSubscription.productTierId]
    : undefined;
  const selectedCloudAccountResourceKey = selectedCloudAccountOffering?.resourceParameters?.find((resource) =>
    resource.resourceId.startsWith("r-injectedaccountconfig")
  )?.urlKey;

  const selectedCloudAccountDescribeQuery = useInstancesDescribe({
    serviceProviderId: selectedCloudAccountOffering?.serviceProviderId || "",
    serviceKey: selectedCloudAccountOffering?.serviceURLKey || "",
    serviceAPIVersion: selectedCloudAccountOffering?.serviceAPIVersion || "",
    serviceEnvironmentKey: selectedCloudAccountOffering?.serviceEnvironmentURLKey || "",
    serviceModelKey: selectedCloudAccountOffering?.serviceModelURLKey || "",
    productTierKey: selectedCloudAccountOffering?.productTierURLKey || "",
    resourceKey: selectedCloudAccountResourceKey || "",
    id: selectedCloudAccountInstance?.id || "",
    subscriptionId: selectedCloudAccountInstance?.subscriptionId,
    ignoreGlobalError: true,
    refetchOnWindowFocus: true,
    enabled: Boolean(
      formMode === "create" &&
        selectedCloudAccountInstance &&
        selectedCloudAccountOffering &&
        selectedCloudAccountResourceKey
    ),
  });

  const describedCloudAccountInstance = selectedCloudAccountDescribeQuery.data as ResourceInstance | undefined;
  const selectedCloudAccountResultParams = getResultParams(describedCloudAccountInstance);

  const cloudNativeNetworks = useMemo(() => {
    const networks =
      selectedCloudAccountResultParams?.cloudNativeNetworks ||
      selectedCloudAccountResultParams?.CloudNativeNetworks ||
      selectedCloudAccountResultParams?.cloud_native_networks ||
      [];

    if (!Array.isArray(networks)) return [];

    return networks.map((network) => ({
      ...network,
      id: network.id || network.ID,
      cloudNativeNetworkId: network.cloudNativeNetworkId || network.CloudNativeNetworkID,
      name: network.name || network.Name,
      region: network.region || network.Region,
      status: network.status || network.Status,
      imported: network.imported ?? network.Imported,
      inUse: network.inUse ?? network.InUse,
      cidr: network.cidr || network.Cidr,
    }));
  }, [selectedCloudAccountResultParams]);

  const nebiusAccountConfigId =
    formMode === "create" && values.cloudProvider === "nebius"
      ? getResultParams(selectedCloudAccountInstance).cloud_provider_account_config_id
      : undefined;
  const nebiusAccountConfigQuery = $api.useQuery(
    "get",
    "/2022-09-01-00/accountconfig/{id}",
    { params: { path: { id: nebiusAccountConfigId ?? "" } }, headers: { "x-ignore-global-error": true } },
    { enabled: typeof nebiusAccountConfigId === "string" && !!nebiusAccountConfigId }
  );
  const nebiusRegionScope = useMemo<NebiusRegionScope>(
    () => ({
      readyRegions: nebiusAccountConfigQuery.data
        ? (nebiusAccountConfigQuery.data.nebiusBindings ?? []).flatMap((binding) =>
            binding.status === "READY" ? [binding.region] : []
          )
        : undefined,
      isLoading: !!nebiusAccountConfigId && nebiusAccountConfigQuery.isPending,
    }),
    [nebiusAccountConfigId, nebiusAccountConfigQuery.data, nebiusAccountConfigQuery.isPending]
  );

  const effectiveCloudAccountInstances = useMemo(
    () =>
      cloudAccountInstances.map((config) =>
        config.id === selectedCloudAccountInstanceId && describedCloudAccountInstance
          ? { ...config, ...describedCloudAccountInstance, label: config.label }
          : config
      ),
    [cloudAccountInstances, describedCloudAccountInstance, selectedCloudAccountInstanceId]
  );

  useEffect(() => {
    const accountConfigFieldExists = resourceCreateSchema?.inputParameters?.some(
      (param) => param.key === "cloud_provider_account_config_id"
    );
    const cloudProviderFieldExists = resourceCreateSchema?.inputParameters?.some(
      (param) => param.key === "cloud_provider"
    );
    const regionFieldExists = resourceCreateSchema?.inputParameters?.some((param) => param.key === "region");
    const supportsExistingVpc = isExistingVpcSupported(values.cloudProvider);
    const accountConfigId = (values.requestParams as Record<string, any>)?.cloud_provider_account_config_id;
    const selectedCloudAccountConfig = effectiveCloudAccountInstances.find((config) => config.id === accountConfigId);
    const createNewVpcDisallowed =
      selectedCloudAccountConfig &&
      getResultParams(selectedCloudAccountConfig).allow_new_cloud_native_network_creation === false;
    const currentVpcType = (values.requestParams as Record<string, any>)?._vpcType;

    if (
      formMode === "create" &&
      accountConfigFieldExists &&
      cloudProviderFieldExists &&
      regionFieldExists &&
      !accountConfigId &&
      currentVpcType
    ) {
      formData.setFieldValue("requestParams._vpcType", "");
    } else if (
      formMode === "create" &&
      accountConfigFieldExists &&
      cloudProviderFieldExists &&
      regionFieldExists &&
      supportsExistingVpc &&
      createNewVpcDisallowed &&
      currentVpcType !== "choose_existing"
    ) {
      formData.setFieldValue("requestParams._vpcType", "choose_existing");
    } else if (
      formMode === "create" &&
      accountConfigFieldExists &&
      cloudProviderFieldExists &&
      regionFieldExists &&
      accountConfigId &&
      !currentVpcType
    ) {
      formData.setFieldValue("requestParams._vpcType", "create_new");
    }
  }, [
    effectiveCloudAccountInstances,
    formData.setFieldValue,
    formMode,
    resourceCreateSchema?.inputParameters,
    values.cloudProvider,
    values.requestParams,
  ]);

  const standardInformationFields = useMemo(() => {
    return getStandardInformationFields(
      servicesObj,
      serviceOfferings,
      deploymentOfferingsObj,
      isFetchingServiceOfferings,
      subscriptions,
      subscriptionsObj,
      isFetchingSubscriptions,
      formData,
      resourceCreateSchema,
      formMode,
      customAvailabilityZones,
      isFetchingCustomAvailabilityZones,
      nonCloudAccountInstances,
      customerVersionSets,
      isFetchingVersionSets,
      isFetchingResourceInstanceIds,
      effectiveCloudAccountInstances,
      isAccountConfigReadinessPending,
      cloudNativeNetworks,
      selectedCloudAccountDescribeQuery.isFetching,
      orgName,
      nebiusRegionScope
    );
  }, [
    deploymentOfferingsObj,
    formMode,
    formData.values,
    resourceCreateSchema,
    customAvailabilityZones,
    subscriptions,
    nonCloudAccountInstances,
    customerVersionSets,
    isFetchingVersionSets,
    effectiveCloudAccountInstances,
    isAccountConfigReadinessPending,
    isFetchingResourceInstanceIds,
    cloudNativeNetworks,
    selectedCloudAccountDescribeQuery.isFetching,
    orgName,
    nebiusRegionScope,
  ]);

  const networkConfigurationFields = useMemo(() => {
    return getNetworkConfigurationFields(
      formMode,
      formData,
      formData.values,
      resourceCreateSchema,
      deploymentOfferingsObj,
      resources,
      customNetworks,
      isFetchingCustomNetworks
    );
  }, [
    formMode,
    formData.values,
    resourceCreateSchema,
    deploymentOfferingsObj,
    resources,
    customNetworks,
    isFetchingCustomNetworks,
  ]);

  // Required parameters whose current value the API does not return (not in the DESCRIBE outputs).
  const hiddenValueKeys = useMemo(() => {
    if (formMode !== "modify") return undefined;
    const modifiableParams = filterSchemaByCloudProvider(
      resourceModifySchema?.inputParameters || [],
      formData.values.cloudProvider
    ).filter((param) => !REQUEST_PARAMS_FIELDS_TO_FILTER.includes(param.key));
    return getHiddenValueParamKeys(resourceSchemaData?.apis, modifiableParams);
  }, [formMode, resourceSchemaData, resourceModifySchema, formData.values.cloudProvider]);

  const deploymentConfigurationFields = useMemo(() => {
    return getDeploymentConfigurationFields(
      formMode,
      formData.values,
      resourceCreateSchema,
      resourceIdInstancesHashMap,
      isFetchingResourceInstanceIds,
      { hiddenValueKeys, onBadNumberInput: handleBadNumberInput }
    );
  }, [
    formMode,
    formData.values,
    resourceCreateSchema,
    resourceIdInstancesHashMap,
    isFetchingResourceInstanceIds,
    hiddenValueKeys,
    handleBadNumberInput,
  ]);

  const sections = useMemo(
    () => [
      {
        title: "Standard Information",
        fields: standardInformationFields,
      },
      {
        title: "Network Configuration",
        fields: networkConfigurationFields,
      },
      {
        title: "Deployment Configuration",
        fields: deploymentConfigurationFields,
      },
    ],
    [standardInformationFields, networkConfigurationFields, deploymentConfigurationFields]
  );

  if (isFetchingServiceOfferings || isFetchingSubscriptions || !initialValues) {
    return <LoadingSpinner />;
  }

  return (
    // @ts-ignore
    <Form className="grid grid-cols-7 gap-8" onSubmit={formData.handleSubmit} noValidate={formMode === "modify"}>
      <div className="space-y-6 col-span-5">
        <CardWithTitle title="Standard Information">
          <div className="space-y-6">
            {standardInformationFields.map((field, index) => {
              return <GridDynamicField key={index} field={field} formData={formData} />;
            })}
          </div>
        </CardWithTitle>

        {isFetchingVersionSets || isFetchingResourceSchema || !networkConfigurationFields.length ? null : (
          <CardWithTitle title="Network Configuration">
            <div className="space-y-6">
              {networkConfigurationFields.map((field, index) => {
                return <GridDynamicField key={index} field={field} formData={formData} />;
              })}
            </div>
          </CardWithTitle>
        )}
        {isFetchingVersionSets || isFetchingResourceSchema ? (
          <LoadingSpinner />
        ) : !deploymentConfigurationFields.length ? null : (
          <CardWithTitle title="Deployment Configuration">
            <div className="space-y-6">
              {deploymentConfigurationFields.map((field, index) => {
                return <GridDynamicField key={index} field={field} formData={formData} />;
              })}
            </div>
          </CardWithTitle>
        )}
      </div>

      <div className="col-span-2">
        <div
          style={{
            position: "sticky",
            top: "104px",
            minHeight: "660px",
            border: `1px solid ${colors.gray300}`,
            boxShadow: "0px 2px 2px -1px #0A0D120A, 0px 4px 6px -2px #0A0D1208",
          }}
          className="bg-white rounded-xl flex flex-col"
        >
          <div className="py-4 px-6 border-b border-gray-200">
            <Text size="large" weight="semibold" color={colors.purple600}>
              Deployment Instance Summary
            </Text>
          </div>

          <PreviewCard formData={formData} sections={sections} />

          <div
            style={{
              margin: "0px 16px 20px",
              paddingTop: "20px",
              borderTop: "1px solid #E9EAEB",
            }}
            className="flex items-center gap-3"
          >
            <Button
              data-testid="cancel-button"
              variant="outlined"
              onClick={() => setIsOverlayOpen(false)}
              disabled={createInstanceMutation.isPending || updateInstanceMutation.isPending}
              sx={{ marginLeft: "auto" }} // Pushes the 2 buttons to the end
            >
              Cancel
            </Button>

            <span>
              <Button
                data-testid="submit-button"
                variant="contained"
                disabled={createInstanceMutation.isPending || updateInstanceMutation.isPending}
                type="submit"
              >
                {formMode === "create" ? "Create" : "Update"}
                {(createInstanceMutation.isPending || updateInstanceMutation.isPending) && <LoadingSpinnerSmall />}
              </Button>
            </span>
          </div>
        </div>
      </div>
    </Form>
  );
};

export default InstanceForm;
