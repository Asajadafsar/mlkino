"use client";

import {createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode} from "react";
import {apiOrigin, useLandingSession} from "./Session";
import {useLandingAppearance} from "./Appearance";
import {setFileFavorite} from "./favoriteAction";
import {reportOperation} from "./OperationFeedback";

const emptyIds = new Set<number>();
type Favorites = {
  ids: Set<number>; pending: Set<number>; loading: boolean; enabled: boolean;
  revision: number; toggle: (id: number) => Promise<boolean | undefined>;
};
const Context = createContext<Favorites>({ids: emptyIds, pending: emptyIds, loading: true, enabled: true, revision: 0, toggle: async () => undefined});

export function favoriteLogin() {
  window.location.assign(process.env.NODE_ENV === "development" ? `http://${window.location.hostname}:3000/login` : "/panel/login");
}

export function LandingFavoritesProvider({children}: {children: ReactNode}) {
  const {user, loading} = useLandingSession();
  const enabled = useLandingAppearance().features?.favorites !== false;
  return <AccountFavorites key={`${user?.id ?? "guest"}:${enabled}`} userId={user?.id} sessionLoading={loading} enabled={enabled}>{children}</AccountFavorites>;
}

function AccountFavorites({userId, sessionLoading, enabled, children}: {
  userId?: number; sessionLoading: boolean; enabled: boolean; children: ReactNode;
}) {
  const [ids, setIds] = useState<Set<number>>(emptyIds);
  const [pending, setPending] = useState<Set<number>>(emptyIds);
  const [loading, setLoading] = useState(Boolean(userId && enabled));
  const [revision, setRevision] = useState(0);
  const currentIds = useRef(emptyIds);
  const busyIds = useRef(new Set<number>());
  const ready = useRef(false);
  const request = useRef<AbortController | null>(null);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    if (!userId || !enabled) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(`${apiOrigin()}/api/panel/workflows/favorites/?ids=true&kind=file`, {
        credentials: "include", cache: "no-store", signal: controller.signal,
      });
      if (!response.ok) throw Error("دریافت وضعیت علاقه‌مندی‌ها انجام نشد؛ دوباره تلاش کنید.");
      const {data} = await response.json();
      if (!Array.isArray(data?.ids)) throw Error("پاسخ علاقه‌مندی‌ها نامعتبر است.");
      if (!controller.signal.aborted && alive.current) {
        currentIds.current = new Set<number>(data.ids.map(Number));
        setIds(currentIds.current);
        ready.current = true;
        setRevision(value => value + 1);
      }
    } finally {
      if (!controller.signal.aborted && alive.current) setLoading(false);
    }
  }, [userId, enabled]);

  useEffect(() => {
    alive.current = true;
    if (!sessionLoading) void reload().catch(() => {});
    const refresh = () => {if (!sessionLoading) void reload().catch(() => {});};
    window.addEventListener("focus", refresh);
    return () => {alive.current = false; request.current?.abort(); window.removeEventListener("focus", refresh);};
  }, [reload, sessionLoading]);

  async function toggle(id: number) {
    if (sessionLoading || busyIds.current.has(id)) return;
    if (!userId) {favoriteLogin(); return;}
    if (!enabled) return;
    busyIds.current.add(id);
    setPending(new Set(busyIds.current));
    try {
      if (!ready.current) {
        try {await reload();} catch {
          reportOperation("دریافت وضعیت علاقه‌مندی‌ها انجام نشد؛ دوباره تلاش کنید.", "error");
          return;
        }
        if (!ready.current || !alive.current) return;
      }
      const saved = !currentIds.current.has(id);
      await setFileFavorite(id, saved);
      if (!alive.current) return;
      request.current?.abort();
      setLoading(false);
      const next = new Set(currentIds.current);
      if (saved) next.add(id); else next.delete(id);
      currentIds.current = next;
      setIds(next);
      setRevision(value => value + 1);
      return saved;
    } catch (reason) {
      if (alive.current && reason instanceof Error && "status" in reason && reason.status === 401) favoriteLogin();
    } finally {
      busyIds.current.delete(id);
      if (alive.current) setPending(new Set(busyIds.current));
    }
  }

  return <Context.Provider value={{ids, pending, loading: sessionLoading || loading, enabled, revision, toggle}}>{children}</Context.Provider>;
}

export function useFileFavorite(id: number) {
  const favorites = useContext(Context);
  return {saved: favorites.ids.has(id), disabled: favorites.loading || favorites.pending.has(id) || !favorites.enabled,
    toggle: () => favorites.toggle(id)};
}
export const useLandingFavorites = () => useContext(Context);
