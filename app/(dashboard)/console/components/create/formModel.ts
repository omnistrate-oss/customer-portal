import { REQUEST_PARAMS_FIELDS_TO_FILTER } from "app/(dashboard)/instances/constants";
import { filterSchemaByCloudProvider } from "app/(dashboard)/instances/utils";
import * as yup from "yup";

import { InputParameter } from "src/types/serviceOffering";

import { includesOpenToAll } from "../../registry/networkAccess";
import {
  ConsoleCheckboxGroup,
  ConsoleFieldWidget,
  ConsoleFormSection,
  ConsoleOptionCard,
  ConsoleServiceDefinition,
} from "../../registry/types";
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
  optionCards?: Record<string, ConsoleOptionCard>;
  visibleWhen?: (values: Record<string, string>) => boolean;
  requiredWhen?: (values: Record<string, string>) => boolean;
  validate?: (value: string, values: Record<string, string>) => string | undefined;
  sendEmpty: boolean;
  transitions?: Record<string, string[]>;
};

const NUMERIC_TYPES = ["number", "float64", "int", "int64", "integer"];

export const isNumericType = (type: string) => NUMERIC_TYPES.includes(type.toLowerCase());

// The customer API can return labeledOptions (label to value), which the generated type omits
type InputParameterWithLabels = InputParameter & { labeledOptions?: Record<string, string> };

const getOptions = (param: InputParameter): { options: string[]; labels: Record<string, string> } => {
  const labeled = (param as InputParameterWithLabels).labeledOptions;
  if (labeled && Object.keys(labeled).length) {
    return {
      options: Object.values(labeled),
      labels: Object.fromEntries(Object.entries(labeled).map(([label, value]) => [value, label])),
    };
  }
  return { options: param.options || [], labels: {} };
};

const belongsToCheckboxGroup = (key: string, service: ConsoleServiceDefinition) =>
  (service.create.checkboxGroups || []).some((group) => group.match(key));

const defaultWidget = (param: InputParameter): ConsoleFieldWidget => {
  const type = param.type.toLowerCase();
  if (type === "password") return "password";
  if (getOptions(param).options.length) return "select";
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
    .filter((param) => !belongsToCheckboxGroup(param.key, service))
    .filter((param) => {
      // A parameter superseded by another one that the offering has, such as memberCount by deploymentMode
      const supersededBy = service.create.fields[param.key]?.hiddenWhenParamPresent;
      return !supersededBy || !params.some((other) => other.key === supersededBy);
    })
    .map((param) => {
      const override = service.create.fields[param.key] || {};
      const apiOptions = getOptions(param);
      const unordered = apiOptions.options.length ? apiOptions.options : override.options || [];
      const options = override.compareOptions ? [...unordered].sort(override.compareOptions) : unordered;
      const labels = apiOptions.labels;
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
        options,
        optionLabels: { ...labels, ...(override.optionLabels || {}) },
        segmentOptions,
        unit: override.unit,
        min,
        max,
        regex: param.regex,
        confirm: !!override.confirm,
        defaultValue: param.defaultValue,
        optionCards: override.optionCards,
        visibleWhen: override.visibleWhen,
        requiredWhen: override.requiredWhen,
        validate: override.validate,
        sendEmpty: !!override.sendEmpty,
        transitions: override.transitions,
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
  const hasOptions = (field.widget === "select" || field.widget === "cards") && field.options.length > 0;
  // An empty default that is not one of the options means "no default", as on the MySQL deploymentMode
  const emptyDefault = field.defaultValue === "" && hasOptions && !field.options.includes("");
  if (field.defaultValue !== undefined && field.defaultValue !== null && !emptyDefault)
    return String(field.defaultValue);
  if (hasOptions) return field.options[0];
  if (field.widget === "segmented" && field.segmentOptions.length) return String(field.segmentOptions[0]);
  return "";
};

/**
 * Form key that holds the repeated entry of a field with `confirm` set, or "true" when the viewer
 * confirmed that a "sourceRanges" field may admit every address. It is never sent to the API.
 */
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

    // A hidden field keeps its value but is not checked, so that a value entered before the field
    // was hidden cannot block the form. The parent is the requestParams object.
    const { visibleWhen, requiredWhen } = field;
    const isHidden = (parent: unknown) => !!visibleWhen && !visibleWhen(parent as Record<string, string>);

    let schema = yup.string();
    const { validate } = field;
    if (validate) {
      // A custom check with a specific message runs before the API's generic regex
      schema = schema.test("valid", function (value) {
        if (!value || isHidden(this.parent)) return true;
        const message = validate(value, this.parent as Record<string, string>);
        return message ? this.createError({ message }) : true;
      });
    }
    if (field.widget === "sourceRanges") {
      schema = schema.test(
        "open-to-all",
        "Confirm that every IPv4 address may connect, or remove 0.0.0.0/0",
        function (value) {
          const parent = this.parent as Record<string, string>;
          return isHidden(parent) || !includesOpenToAll(value) || parent[confirmKey(field.key)] === "true";
        }
      );
    }
    if (field.regex) {
      try {
        const pattern = new RegExp(field.regex);
        schema = schema.test("format", `${field.label} has an invalid format`, function (value) {
          return value === undefined || value === null || isHidden(this.parent) || pattern.test(value);
        });
      } catch {
        // The API returned a pattern that JavaScript cannot compile; the backend still validates it.
      }
    }
    if (requiredWhen) {
      schema = schema.test("required-when", `${field.label} is required`, function (value) {
        return isHidden(this.parent) || !requiredWhen(this.parent as Record<string, string>) || !!value?.trim();
      });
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
 * empty strings left out unless the field sets `sendEmpty`.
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
    if (raw === undefined || raw === null || raw === "") {
      if (field.sendEmpty && !isNumericType(field.type)) result[field.key] = "";
      return;
    }
    const type = field.type.toLowerCase();
    if (isNumericType(type)) result[field.key] = Number(raw);
    else if (type === "boolean") result[field.key] = raw === "true";
    else if (type === "password") result[field.key] = raw;
    else result[field.key] = String(raw).trim();
  });
  return result;
};

export type ConsoleCheckboxItem = {
  key: string;
  name: string;
  summary: string;
  defaultValue: string;
  modifiable: boolean;
};

/** The API parameters of one checkbox group, ordered by the group's categories. */
export const getCheckboxGroupItems = (params: InputParameter[], group: ConsoleCheckboxGroup): ConsoleCheckboxItem[] => {
  const order = (group.categories || []).flatMap((category) => category.items);
  return (filterSchemaByCloudProvider(params, CONSOLE_CLOUD_PROVIDER) as InputParameter[])
    .filter((param) => group.match(param.key))
    .map((param) => {
      const { name, summary } = group.describe(param);
      return {
        key: param.key,
        name,
        summary,
        defaultValue: param.defaultValue ?? group.uncheckedValue,
        modifiable: param.modifiable,
      };
    })
    .sort((a, b) => {
      const indexA = order.indexOf(a.name);
      const indexB = order.indexOf(b.name);
      return (
        (indexA === -1 ? order.length : indexA) - (indexB === -1 ? order.length : indexB) ||
        a.name.localeCompare(b.name)
      );
    });
};

/** Splits a "<name>: <summary>" description, falling back to the display name */
export const describeFromDescription = (param: { key: string; displayName: string; description: string }) => {
  const separator = param.description.indexOf(":");
  if (separator > 0) {
    return {
      name: param.description.slice(0, separator).trim(),
      summary: param.description.slice(separator + 1).trim(),
    };
  }
  return { name: param.displayName || param.key, summary: param.description };
};
