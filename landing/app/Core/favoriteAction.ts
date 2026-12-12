import {reportOperation} from "./OperationFeedback";
import {apiOrigin} from "./Session";

export async function setFileFavorite(id: number, saved: boolean) {
  try {
    const origin = apiOrigin();
    const csrf = await fetch(`${origin}/api/accounts/csrf/`, {credentials: "include", cache: "no-store"});
    if (!csrf.ok) throw new Error("عملیات علاقه‌مندی انجام نشد.");
    const {csrfToken} = await csrf.json();
    const response = await fetch(`${origin}/api/panel/workflows/favorites/${saved ? "" : `${id}/`}`, {
      credentials: "include",
      method: saved ? "POST" : "DELETE",
      headers: {"Content-Type": "application/json", "X-CSRFToken": csrfToken},
      body: saved ? JSON.stringify({property_id: id}) : undefined,
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw Object.assign(new Error(response.status === 401 ? "برای ذخیرهٔ فایل وارد حساب شوید." :
        payload?.message || "عملیات علاقه‌مندی انجام نشد."), {status: response.status});
    }
    reportOperation(saved ? "ملک به علاقه‌مندی‌ها اضافه شد." : "ملک از علاقه‌مندی‌ها حذف شد.", "success");
  } catch (reason) {
    const message = reason instanceof Error && /[؀-ۿ]/.test(reason.message) ? reason.message : "عملیات علاقه‌مندی انجام نشد.";
    reportOperation(message, "error");
    throw reason;
  }
}
