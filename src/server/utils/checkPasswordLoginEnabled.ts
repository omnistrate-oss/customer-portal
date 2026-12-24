export function checkPasswordLoginEnabled(): boolean {
  return process.env.DISABLE_PASSWORD_LOGIN?.toLowerCase() !== "true";
}
