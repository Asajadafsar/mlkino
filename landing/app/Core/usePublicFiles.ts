"use client";

import {useEffect, useState} from "react";
import {apiOrigin} from "./Session";
import {getPublicFiles} from "./publicFiles";

export function usePublicFiles(filters: string, kind: "file" | "request" = "file", enabled = true) {
  const [state, setState] = useState<{key: string; data?: Awaited<ReturnType<typeof getPublicFiles>>; error?: string}>();
  const key = `${kind}:${filters}`;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    getPublicFiles(apiOrigin(), filters, controller.signal, kind).then(data => {
      if (!controller.signal.aborted) setState({key, data});
    }).catch(error => {
      if (!controller.signal.aborted) setState({key, error: error.message});
    });
    return () => controller.abort();
  }, [filters, key, kind, enabled]);
  return enabled && state?.key === key ? state : undefined;
}
