"use client";

import {useEffect, useMemo, useSyncExternalStore} from "react";
import {apiOrigin} from "./Session";
import {getPublicFiles} from "./publicFiles";
import {catalogFeedQuery, createPublicCatalogFeed} from "./publicCatalogFeed";

export function useInfinitePublicFiles(filters: string, kind: "file" | "request", enabled = true) {
  const query = catalogFeedQuery(filters);
  const feedFilters = query.filters, firstPage = query.firstPage;
  const feed = useMemo(() => createPublicCatalogFeed((page, signal) => {
    if (!enabled) throw new Error("فیلترهای جستجو معتبر نیستند.");
    const params = new URLSearchParams(feedFilters);
    params.set("page", String(page));
    return getPublicFiles(apiOrigin(), params.toString(), signal, kind);
  }, firstPage), [feedFilters, firstPage, kind, enabled]);
  const state = useSyncExternalStore(feed.subscribe, feed.getSnapshot, feed.getSnapshot);

  useEffect(() => {
    if (enabled) void feed.loadMore();
    return () => feed.cancel();
  }, [feed, enabled]);

  return {
    ...state,
    loading: enabled && (state.loading || (state.count === undefined && !state.error)),
    hasMore: enabled && state.count !== undefined && state.hasMore,
    loadMore: feed.loadMore, retry: feed.retry,
  };
}
