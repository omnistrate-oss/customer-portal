// Pure helpers for the modify-instance form. Required parameters whose current value the API does not return
// ("hidden values") stay editable, and leaving them empty keeps the stored value. Dependency-free on purpose so
// `node --test` can import it without resolving tsconfig aliases.

type ModifyParam = {
  key: string;
  displayName?: string;
  type?: string;
  required?: boolean;
  custom?: boolean;
  modifiable?: boolean;
};

type ModifyApi = {
  verb?: string;
  outputParameters?: Array<{ key?: string }>;
};

type ModifySchemaParam = { key: string; type?: string };

export const MODIFY_HIDDEN_VALUE_HINT = "The current value stays the same unless you change it.";

const NUMBER_TYPES = ["number", "float64"];
const SECRET_TYPES = ["password", "secret"];

/** `0` and `false` are values; only missing, `""` and empty arrays are empty. */
export const isEmptyModifyValue = (value: unknown): boolean =>
  value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);

/**
 * Keys of required, modifiable, custom parameters whose current value is not returned: absent from the
 * DESCRIBE API's output parameters. Pass the schema already filtered by cloud provider.
 */
export const getHiddenValueParamKeys = (apis: ModifyApi[] | undefined, modifiable: ModifyParam[]): Set<string> => {
  const describeApi = apis?.find((api) => api.verb === "DESCRIBE");
  if (!describeApi) return new Set();
  const exportedKeys = new Set((describeApi.outputParameters || []).map((output) => output.key));
  return new Set(
    modifiable
      .filter((param) => param.required && param.modifiable && param.custom && !exportedKeys.has(param.key))
      .map((param) => param.key)
  );
};

export const isSecretParamType = (type?: string): boolean => SECRET_TYPES.includes(type?.toLowerCase() ?? "");

/** Input placeholder: dots for passwords and secrets, "Unchanged" for every other hidden value. */
export const getHiddenValuePlaceholder = (type?: string): string =>
  isSecretParamType(type) ? "••••••••" : "Unchanged";

/** Summary text for a hidden value: asterisks for passwords and secrets, "Not visible" (with an icon) otherwise. */
export const getHiddenValuePreview = (type?: string): string => (isSecretParamType(type) ? "********" : "Not visible");

/** Inline error for a modify field, or undefined when the value is acceptable. */
export const getModifyFieldError = (
  param: ModifyParam,
  value: unknown,
  previousValue: unknown,
  hasBadNumberInput?: boolean
): string | undefined => {
  const isNumber = NUMBER_TYPES.includes(param.type?.toLowerCase() ?? "");
  if (hasBadNumberInput || (isNumber && !isEmptyModifyValue(value) && Number.isNaN(Number(value)))) {
    return "Enter a valid number";
  }
  // Decision CP-2: the API never returns some values, so an untouched required field must not block Save.
  if (param.required && isEmptyModifyValue(value) && !isEmptyModifyValue(previousValue)) {
    return `${param.displayName || param.key} is required`;
  }
  return undefined;
};

const stringify = (value: unknown): string => {
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
};

/**
 * Builds the `requestParams` of a modify request: only keys whose value changed. An empty value for a key that
 * had no value is skipped, so a hidden field the user typed in and deleted is never sent as "".
 */
export const buildModifyRequestParams = (
  values: Record<string, unknown>,
  previous: Record<string, unknown>,
  modifySchema: ModifySchemaParam[]
): Record<string, unknown> => {
  const requestParams: Record<string, unknown> = {};

  for (const key in values) {
    const value = values[key];
    if (previous[key] === value) continue;
    // Decision CP-2: an empty value would overwrite the stored one, for example a password.
    if (isEmptyModifyValue(value) && isEmptyModifyValue(previous[key])) continue;

    switch (modifySchema.find((param) => param.key === key)?.type?.toLowerCase()) {
      case "number":
        requestParams[key] = Number(value);
        break;
      case "float64": {
        // An unparseable value is left as typed so the caller can reject it.
        const output = Number(value);
        requestParams[key] = Number.isNaN(output) ? value : output;
        break;
      }
      case "boolean":
        requestParams[key] = value === "true";
        break;
      case "any":
        requestParams[key] =
          value !== undefined && value !== null && typeof value !== "string" ? stringify(value) : value;
        break;
      default:
        requestParams[key] = value;
    }
  }

  return requestParams;
};
