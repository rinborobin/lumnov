import { useState } from 'react';

// Client-side pages over a list that may change while you look at it (polling): the page is
// clamped when the list shrinks. To start again at page 1, remount the owner with a new key.
export function usePagination(items, pageSize) {
  const [page, setPage] = useState(1);
  const total = items?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  return {
    items: items ? items.slice((current - 1) * pageSize, current * pageSize) : [],
    page: current,
    pages,
    total,
    setPage,
  };
}
