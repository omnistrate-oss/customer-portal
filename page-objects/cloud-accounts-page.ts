import type { Locator, Page } from "@playwright/test";

import { cloudAccountsTestIds } from "src/constants/testIds/cloud-accounts";

import { PageURLs } from "./pages";

type BindingField = "projectID" | "serviceAccountID" | "publicKeyID" | "privateKeyPEM";

export class CloudAccountsPage {
  readonly page: Page;
  readonly testIds = cloudAccountsTestIds;

  constructor(page: Page) {
    this.page = page;
  }

  async navigate(): Promise<void> {
    await this.page.goto(PageURLs.cloudAccounts);
  }

  async selectAccount(instanceId: string): Promise<void> {
    await this.page.getByTestId(instanceId).getByRole("checkbox").check();
  }

  async openActions(): Promise<void> {
    await this.page.getByTestId(this.testIds.actionsMenu).click();
  }

  action(testId: string): Locator {
    return this.page.getByTestId(testId);
  }

  async openModifyBindings(instanceId: string): Promise<void> {
    await this.selectAccount(instanceId);
    await this.openActions();
    await this.action(this.testIds.modifyBindingsAction).click();
  }

  /** Hovers a disabled control and returns the tooltip with the reason. */
  async disabledReason(control: Locator): Promise<Locator> {
    await control.locator("xpath=..").hover();
    // A tooltip opened earlier can still be fading out; the newest one is added last.
    return this.page.getByRole("tooltip").last();
  }

  /** Opens a collapsed binding; only one binding is open at a time. */
  async expandBinding(index: number): Promise<void> {
    await this.page.getByText(`Binding ${index + 1}`, { exact: true }).click();
  }

  bindingButton(index: number, action: "delete" | "edit" | "verify"): Locator {
    return this.page.getByTestId(this.testIds.bindingButton(index, action));
  }

  async retypeSavedKey(index: number, privateKeyPEM: string): Promise<void> {
    await this.bindingButton(index, "edit").click();
    await this.bindingInput(index, "privateKeyPEM").fill(privateKeyPEM);
  }

  bindingInput(index: number, field: BindingField): Locator {
    return this.page.getByTestId(this.testIds.bindingField(index, field)).locator("input:visible, textarea:visible");
  }

  async fillBinding(index: number, values: Record<BindingField, string>): Promise<void> {
    for (const [field, value] of Object.entries(values) as Array<[BindingField, string]>) {
      await this.bindingInput(index, field).fill(value);
    }
  }

  bindingStatusMessage(index: number): Locator {
    return this.page.getByTestId(this.testIds.bindingStatusMessage(index));
  }

  async typeConfirmation(text: string): Promise<void> {
    await this.page.locator("#confirmationText").fill(text);
  }
}
