/** Guests may continue to panel login; system administrators have read-only property access. */
export function canShowPropertySubmission(role: string | null | undefined, loading: boolean) {
  return !loading && role !== "superadmin";
}

export function propertySubmissionUrls(
  panelUrl = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_PANEL_URL : undefined,
  development = process.env.NODE_ENV === "development",
) {
  // Production serves both apps on one domain. A copied local env must not change that destination.
  const base = development ? (panelUrl?.trim() || "https://mlkino.com/panel").replace(/\/+$/, "") : "/panel";
  return {panel: base, file: `${base}/files/create`, request: `${base}/requests/create`};
}
