"use client";

import * as React from "react";

// LoadMoreSentinel sits under an infinitely scrolled list and calls onLoadMore when it
// comes within 600px of the viewport. Pass busy while the next batch is loading: when it
// clears, a fresh observer reports the current position again, so a tall screen keeps
// loading until it is filled.
export function LoadMoreSentinel({ onLoadMore, busy }: { onLoadMore: () => void; busy: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const onLoadMoreRef = React.useRef(onLoadMore);
  React.useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
  }, [onLoadMore]);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || busy) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMoreRef.current();
      },
      { rootMargin: "0px 0px 600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [busy]);

  return <div ref={ref} aria-hidden className="h-px" />;
}

// fetchWindow loads the first `count` rows of a server-paged list in chunks of `chunk`
// (the endpoint's page-size cap), in parallel, and joins them in order.
export async function fetchWindow<T, R extends { items: T[]; total: number }>(
  count: number,
  chunk: number,
  fetchPage: (page: number, pageSize: number) => Promise<R>,
): Promise<R> {
  // Small windows go out as one request of exactly `count` rows.
  const size = Math.max(1, Math.min(count, chunk));
  const pages = Math.ceil(count / size);
  const results = await Promise.all(Array.from({ length: pages }, (_, i) => fetchPage(i + 1, size)));
  return { ...results[0], items: results.flatMap((r) => r.items).slice(0, count) };
}
