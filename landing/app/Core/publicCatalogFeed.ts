import type {PropertyType} from "./types";
import type {getPublicFiles} from "./publicFiles";

type CatalogPage = Awaited<ReturnType<typeof getPublicFiles>>;
type LoadPage = (page: number, signal: AbortSignal) => Promise<CatalogPage>;
export const PUBLIC_CATALOG_PAGE_SIZE = 20;
export type CatalogFeedState = {
  items: PropertyType[];
  count?: number;
  firstPage: number;
  page: number;
  pageSize: number;
  loading: boolean;
  hasMore: boolean;
  error: string;
};

export function catalogFeedQuery(filters: string) {
  const params = new URLSearchParams(filters);
  const requested = Number(params.get("page"));
  const firstPage = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  params.delete("page");
  params.set("page_size", String(PUBLIC_CATALOG_PAGE_SIZE));
  params.sort();
  return {filters: params.toString(), firstPage};
}

// One feed per filter/sort/kind: stale requests cannot append to another feed.
export function createPublicCatalogFeed(loadPage: LoadPage, firstPage = 1) {
  let state: CatalogFeedState = {items: [], firstPage, page: firstPage - 1, pageSize: PUBLIC_CATALOG_PAGE_SIZE, loading: false, hasMore: true, error: ""};
  let request: AbortController | undefined;
  const listeners = new Set<() => void>();
  const update = (next: Partial<CatalogFeedState>) => {
    state = {...state, ...next};
    listeners.forEach(listener => listener());
  };

  async function loadMore() {
    if (state.loading || !state.hasMore || state.error) return;
    const controller = new AbortController();
    request = controller;
    const page = state.page + 1;
    update({loading: true, error: ""});
    try {
      const result = await loadPage(page, controller.signal);
      if (controller.signal.aborted || request !== controller) return;
      const ids = new Set(state.items.map(item => item.id));
      const added = result.items.filter(item => {
        if (ids.has(item.id)) return false;
        ids.add(item.id);
        return true;
      });
      update({
        items: [...state.items, ...added], count: result.count,
        page: result.page, pageSize: result.pageSize, loading: false,
        // An empty page must stop observation even if totals have gone stale.
        hasMore: result.hasMore && result.items.length > 0, error: "",
      });
    } catch (error) {
      if (controller.signal.aborted || request !== controller) return;
      update({loading: false, error: error instanceof Error ? error.message : "دریافت آگهی‌ها انجام نشد."});
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {listeners.delete(listener);};
    },
    loadMore,
    retry() {
      if (state.loading) return;
      update({error: ""});
      return loadMore();
    },
    cancel() {
      request?.abort();
      request = undefined;
      if (state.loading) update({loading: false});
    },
  };
}
