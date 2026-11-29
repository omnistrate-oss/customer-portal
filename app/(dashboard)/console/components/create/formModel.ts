import { REQUEST_PARAMS_FIELDS_TO_FILTER } from "app/(dashboard)/instances/constants";
import { filterSchemaByCloudProvider } from "app/(dashboard)/instances/utils";
import * as yup from "yup";

import { InputParameter } from "src/types/serviceOffering";

import { ConsoleFieldWidget, ConsoleFormSection, ConsoleServiceDefinition } from "../../registry/types";
import { CONSOLE_CLOUD_PROVIDER } from "../../utils";

export type ConsoleFieldDescriptor = {
  key: string;
  label: string;
  description: string;
  type: string;
  widget: ConsoleFieldWidget;
  required: boolean;
  modifiable: boolean;
  options: string[];
  optionLabels: Record<string, string>;
  segmentOptions: number[];
  unit?: string;
  min?: number;
  max?: number;
  regex?: string;
  confirm: boolean;
  defaultValue?: string;
};

const NUMERIC_TYPES = ["number", "float64", "int", "int64", "integer"];

export const isNumericType = (type: string) => NUMERIC_TYPES.includes(type.toLowerCase());

const defaultWidget = (param: InputParameter): ConsoleFieldWidget => {
  const type = param.type.toLowerCase();
  if (type === "password") return "password";
  if (param.options?.length) return "select";
  if (isNumericType(type)) return "number";
  return "text";
};

/**
 * Turns the offering's API parameters into form fields. The API decides which fields
 * exist, whether they are required, their options and defaults; the registry entry only
 * supplies labels, widgets, units and ranges.
 */
export const getFieldDescriptors = (
  params: InputParameter[],
  service: ConsoleServiceDefinition
): ConsoleFieldDescriptor[] =>
  (filterSchemaByCloudProvider(params, CONSOLE_CLOUD_PROVIDER) as InputParameter[])
    .filter((param) => !REQUEST_PARAMS_FIELDS_TO_FILTER.includes(param.key))
    .filter((param) => !["cloud_provider_account_config_id", "network_type"].includes(param.key))
    .map((param) => {
      const override = service.create.fields[param.key] || {};
      const widget = override.widget || defaultWidget(param);
      const min = override.min;
      const max = override.max;
      const segmentOptions =
        widget === "segmented" && min !== undefined && max !== undefined && max - min <= 12
          ? Array.from({ length: max - min + 1 }, (_, index) => min + index)
          : [];
      return {
        key: param.key,
        label: override.label || param.displayName || param.key,
        description: override.description ?? param.description ?? "",
        type: param.type,
        widget: widget === "segmented" && !segmentOptions.length ? "number" : widget,
        required: param.required,
        modifiable: param.modifiable,
        options: param.options || [],
        optionLabels: override.optionLabels || {},
        segmentOptions,
        unit: override.unit,
        min,
        max,
        regex: param.regex,
        confirm: !!override.confirm,
        defaultValue: param.defaultValue,
      };
    });

export type ConsoleFormGroup = { title?: string; fields: ConsoleFieldDescriptor[]; collapsible?: boolean };

/**
 * Groups the fields by the registry's sections. Required fields that no section names
 * appear in a leading group so they are never hidden; optional ones go to a collapsed
 * "Additional parameters" group.
 */
export const groupFields = (fields: ConsoleFieldDescriptor[], sections: ConsoleFormSection[]): ConsoleFormGroup[] => {
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const assigned = new Set(sections.flatMap((section) => section.params));
  const groups: ConsoleFormGroup[] = [];

  const unassignedRequired = fields.filter((field) => !assigned.has(field.key) && field.required);
  if (unassignedRequired.length) groups.push({ fields: unassignedRequired });

  sections.forEach((section) => {
    const sectionFields = section.params
      .map((key) => byKey.get(key))
      .filter((field): field is ConsoleFieldDescriptor => !!field);
    if (sectionFields.length) groups.push({ title: section.title, fields: sectionFields });
  });

  const unassignedOptional = fields.filter((field) => !assigned.has(field.key) && !field.required);
  if (unassignedOptional.length) {
    groups.push({ title: "Additional parameters", fields: unassignedOptional, collapsible: true });
  }

  return groups;
};

export const getInitialParamValue = (field: ConsoleFieldDescriptor): string => {
  if (field.defaultValue !== undefined && field.defaultValue !== null) return String(field.defaultValue);
  if (field.widget === "select" && field.options.length) return field.options[0];
  if (field.widget === "segmented" && field.segmentOptions.length) return String(field.segmentOptions[0]);
  return "";
};

/** Form key that holds the repeated entry of a field with `confirm` set. It is never sent to the API. */
export const confirmKey = (key: string) => `${key}__confirm`;

/** Builds the Yup schema for the request parameters and their confirmation entries. */
export const getParamsValidationSchema = (fields: ConsoleFieldDescriptor[]) => {
  const paramShape: Record<string, yup.AnySchema> = {};

  fields.forEach((field) => {
    if (isNumericType(field.type) || field.widget === "number" || field.widget === "segmented") {
      let schema = yup
        .number()
        .transform((value, original) => (original === "" ? undefined : value))
        .typeError(`${field.label} must be a number`);
      if (field.min !== undefined) schema = schema.min(field.min, `${field.label} must be at least ${field.min}`);
      if (field.max !== undefined) schema = schema.max(field.max, `${field.label} must be at most ${field.max}`);
      paramShape[field.key] = field.required ? schema.required(`${field.label} is required`) : schema;
      return;
    }

    let schema = yup.string();
    if (field.regex) {
      try {
        schema = schema.matches(new RegExp(field.regex), `${field.label} has an invalid format`);
      } catch {
        // The API returned a pattern that JavaScript cannot compile; the backend still validates it.
      }
    }
    paramShape[field.key] = field.required ? schema.required(`${field.label} is required`) : schema;

    if (field.confirm) {
      paramShape[confirmKey(field.key)] = yup
        .string()
        .oneOf([yup.ref(field.key)], `The ${field.label.toLowerCase()} entries do not match`);
    }
  });

  return yup.object(paramShape);
};

/**
 * Converts form strings to the types the API expects, following the same rules as the
 * default instance form: numbers for numeric types, booleans for Boolean, and optional
 * empty strings left out.
 */
export const toRequestParams = (
  fields: ConsoleFieldDescriptor[],
  values: Record<string, string>,
  onlyKeys?: string[]
): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  fields.forEach((field) => {
    if (onlyKeys && !onlyKeys.includes(field.key)) return;
    const raw = values[field.key];
    if (raw === undefined || raw === null || raw === "") return;
    const type = field.type.toLowerCase();
    if (isNumericType(type)) result[field.key] = Number(raw);
    else if (type === "boolean") result[field.key] = raw === "true";
    else if (type === "password") result[field.key] = raw;
    else result[field.key] = String(raw).trim();
  });
  return result;
};
