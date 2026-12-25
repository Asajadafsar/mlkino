"use client";

import {useLayoutEffect, useRef} from "react";
import {usePathname} from "next/navigation";

export default function RouteScrollReset() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  useLayoutEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    // Keep filters and explicit section links intact; reset only page navigation.
    if (!window.location.hash) window.scrollTo({top: 0, left: 0, behavior: "instant"});
  }, [pathname]);
  return null;
}
