/**
 * Passwords that the NMC² plans export as instance result parameters: the RustFS root password
 * (the S3 secret key) and the Armada admin password. They belong to the customer's own instance,
 * so the console layout passes them to the browser, where the Connect tabs show them masked.
 * Every other credential parameter stays on the server.
 */
export const CONSOLE_EXPORTED_CREDENTIAL_PARAMS = ["rootPassword", "adminPassword"];
