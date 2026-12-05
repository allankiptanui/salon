import Link from 'next/link';

// Server-rendered pager. `href(p)` builds the link for page p, so filters are preserved by the caller.
export function Pagination({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between text-sm">
      {page > 1 ? <Link className="btn-ghost btn-sm" href={href(page - 1)} rel="prev">← Previous</Link> : <span />}
      <span className="text-muted">Page {page} of {pages}</span>
      {page < pages ? <Link className="btn-ghost btn-sm" href={href(page + 1)} rel="next">Next →</Link> : <span />}
    </nav>
  );
}
