"use client";

import {useSyncExternalStore} from "react";
import {CATALOG_VIEW_PREFIX, createCatalogViewPreferenceStore, type CatalogScope, type CatalogView} from "./catalogViewPreference";

const preferences = createCatalogViewPreferenceStore(() => window.localStorage);
const serverView = (): CatalogView => "grid";

function subscribe(listener: () => void) {
  const unsubscribe = preferences.subscribe(listener);
  const storageChanged = (event: StorageEvent) => {
    if (event.storageArea === window.localStorage && (event.key === null || event.key.startsWith(CATALOG_VIEW_PREFIX))) preferences.refresh();
  };
  window.addEventListener("storage", storageChanged);
  return () => {unsubscribe(); window.removeEventListener("storage", storageChanged);};
}

export function useCatalogViewPreference(scope: CatalogScope) {
  const view = useSyncExternalStore(subscribe, () => preferences.read(scope), serverView);
  return [view, (next: CatalogView) => preferences.set(scope, next)] as const;
}
