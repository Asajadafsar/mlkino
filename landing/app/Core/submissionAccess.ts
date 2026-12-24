/** Guests may continue to panel login; system administrators have read-only property access. */
export function canShowPropertySubmission(role: string | null | undefined, loading: boolean) {
  return !loading && role !== "superadmin";
}
