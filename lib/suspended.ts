/** The database refuses writes from a suspended account (migration 0025, errcode 42501, message "Your account is suspended"). */
export const SUSPENDED_MESSAGE = "Your account is suspended, so you can't post, apply or save right now. You can still browse roles.";

export function isSuspendedError(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && /account is suspended/i.test(error.message ?? "");
}
