export const cloudAccountsTestIds = {
  createButton: "create-button",
  wizardNextButton: "wizard-next-button",
  nebiusTenantIdInput: "nebius-tenant-id-input",
  actionsMenu: "actions-select",
  deleteAction: "delete-action-button",
  offboardAction: "offboard-action-button",
  modifyBindingsAction: "modify-bindings-action-button",
  deleteSubmitButton: "delete-submit-button",
  offboardSubmitButton: "offboard-submit-button",
  addBindingButton: "nebius-add-binding-button",
  // projectID -> nebius-binding-0-project-i-d
  bindingField: (index: number, field: string) =>
    `nebius-binding-${index}-${field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
  bindingButton: (index: number, action: "delete" | "edit" | "verify") => `nebius-binding-${index}-${action}-button`,
  bindingStatusMessage: (index: number) => `nebius-binding-${index}-status-message`,
  offboardNebiusBinding: (index: number) => `offboard-nebius-binding-${index}`,
} as const;
