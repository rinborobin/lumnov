// Previous / Next for a list split into pages (use with usePagination). Hidden when it all fits.
export function Pager({ page, pages, setPage, label }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label={label}>
      <button type="button" className="button button--quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}>
        Previous
      </button>
      <span className="pager__status" aria-live="polite">
        Page {page} of {pages}
      </span>
      <button type="button" className="button button--quiet" disabled={page >= pages} onClick={() => setPage(page + 1)}>
        Next
      </button>
    </nav>
  );
}
