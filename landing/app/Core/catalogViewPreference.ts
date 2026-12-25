export type CatalogView = "grid" | "list";
export type CatalogScope = "files" | "vip" | "requests";

export const CATALOG_VIEW_PREFIX = "mlkino:catalog-view:";
export const catalogViewKey = (scope: CatalogScope) => `${CATALOG_VIEW_PREFIX}${scope}`;

type PreferenceStorage = Pick<Storage, "getItem" | "setItem">;

// Keep the current selection usable even when browser storage is unavailable.
export function createCatalogViewPreferenceStore(getStorage: () => PreferenceStorage | undefined) {
  const views = new Map<CatalogScope, CatalogView>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());

  return {
    read(scope: CatalogScope): CatalogView {
      const cached = views.get(scope);
      if (cached) return cached;
      let view: CatalogView = "grid";
      try {
        const saved = getStorage()?.getItem(catalogViewKey(scope));
        if (saved === "grid" || saved === "list") view = saved;
      } catch { /* Storage can be blocked by browser privacy settings. */ }
      views.set(scope, view);
      return view;
    },
    set(scope: CatalogScope, view: CatalogView) {
      if (view !== "grid" && view !== "list") return;
      views.set(scope, view);
      try { getStorage()?.setItem(catalogViewKey(scope), view); } catch { /* Use the in-memory selection. */ }
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh() {
      views.clear();
      notify();
    },
  };
}
