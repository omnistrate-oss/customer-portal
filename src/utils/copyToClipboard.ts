/**
 * Copies text to the clipboard. It is async so that a missing Clipboard API
 * (the browser only provides it on HTTPS and localhost) rejects the promise
 * instead of throwing, which lets callers handle it in `.catch`.
 */
export const copyToClipboard = async (text: string): Promise<void> => {
  await navigator.clipboard.writeText(text);
};
