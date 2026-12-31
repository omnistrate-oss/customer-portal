import { ReactElement } from "react";

import { FormMode } from "src/types/common/enums";

export type Field = {
  label: string;
  subLabel: string | React.ReactNode;
  name: string;
  type?: string;
  description?: React.ReactNode;
  additionalDescription?: React.ReactNode;
  required?: boolean;
  isHidden?: boolean;
  disabled?: boolean;
  disabledMessage?: string;
  dataTestId?: string;

  // For Menu Items in Select Field
  menuItems?: any[];
  isLoading?: boolean;
  emptyMenuText?: string;

  // Radio Buttons
  options?: any[];
  radioLayout?: "row" | "column";

  // Text Field
  placeholder?: string;

  // Password Field
  showPasswordGenerator?: boolean;
  disableShowToggle?: boolean;

  // Number Field: called with the browser's `validity.badInput` on every input event
  onBadNumberInput?: (isBadInput: boolean) => void;

  // Id of the hint element that describes this field (aria-describedby)
  hintId?: string;

  // Code Editor
  language?: "shell" | "json" | "yaml";

  // Generic
  value?: any;
  previewValue?: ((props: { field: Field; formData: any }) => ReactElement | null) | string | null;
  customComponent?: React.ReactNode;
  onChange?: (e: any) => void;
  onBlur?: (e: any) => void;
  skipFormikHandleChange?: boolean;
};

export type Section = {
  title: string;
  fields: Field[];
};

export type FormConfiguration = {
  dataTestId?: string;
  sections: Section[];
  footer: {
    submitButton: Partial<Record<FormMode, string>>;
  };
};
