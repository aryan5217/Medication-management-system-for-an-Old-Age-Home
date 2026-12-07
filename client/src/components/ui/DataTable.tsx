import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  className?: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  keyExtractor: (row: T) => string | number;
  renderMobileCard: (row: T) => React.ReactNode;
  emptyState?: React.ReactNode;
  ariaLabel?: string;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  pageSize?: number;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  renderMobileCard,
  emptyState,
  ariaLabel,
  defaultSort,
  pageSize,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(
    defaultSort || null,
  );
  const [page, setPage] = useState(0);

  const sortedData = useMemo(() => {
    if (!sort) return data;
    const col = columns.find((c) => c.key === sort.key);
    if (!col || !col.sortValue) return data;
    const getter = col.sortValue;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...data].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [data, columns, sort]);

  const effectivePageSize = pageSize && pageSize > 0 ? pageSize : sortedData.length || 1;
  const totalPages = pageSize && pageSize > 0 ? Math.max(1, Math.ceil(sortedData.length / pageSize)) : 1;
  const currentPage = Math.min(page, totalPages - 1);

  const visibleData = useMemo(() => {
    if (!pageSize || pageSize <= 0) return sortedData;
    return sortedData.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  }, [sortedData, pageSize, currentPage]);

  const toggleSort = (key: string) => {
    setPage(0);
    setSort((prev) => {
      if (prev && prev.key === key) {
        return prev.dir === 'asc' ? { key, dir: 'desc' } : null;
      }
      return { key, dir: 'asc' };
    });
  };

  if (data.length === 0) {
    return <>{emptyState || null}</>;
  }

  return (
    <div className="rounded-card border border-rule bg-surface overflow-hidden">
      {/* Mobile Card List (zero horizontal table scroll on phones) */}
      <div className="md:hidden divide-y divide-rule">
        {visibleData.map((row) => (
          <div key={keyExtractor(row)} className="p-4">
            {renderMobileCard(row)}
          </div>
        ))}
      </div>

      {/* Desktop Full-Width Hairline Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse" aria-label={ariaLabel}>
          <thead>
            <tr className="border-b border-rule bg-paper-2 text-xs font-medium text-muted">
              {columns.map((col, idx) => {
                const isSortable = Boolean(col.sortable && col.sortValue);
                const isSorted = sort?.key === col.key;
                const SortIcon = !isSorted
                  ? ArrowUpDown
                  : sort.dir === 'asc'
                    ? ArrowUp
                    : ArrowDown;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={
                      isSortable
                        ? isSorted
                          ? sort.dir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                        : undefined
                    }
                    className={`py-3 whitespace-nowrap ${
                      idx === 0 ? 'pl-5 pr-3' : idx === columns.length - 1 ? 'pl-3 pr-5' : 'px-3'
                    } ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.className || ''}`}
                  >
                    {isSortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1.5 rounded-input font-medium transition-colors duration-micro hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus whitespace-nowrap ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        } ${isSorted ? 'text-ink' : 'text-muted'}`}
                      >
                        <span>{col.header}</span>
                        <SortIcon
                          className={`h-3 w-3 shrink-0 ${isSorted ? 'text-accent' : 'opacity-60'}`}
                          aria-hidden="true"
                        />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-rule text-sm">
            {visibleData.map((row) => (
              <tr
                key={keyExtractor(row)}
                className="hover:bg-paper-2/60 transition-colors duration-micro ease-out"
              >
                {columns.map((col, idx) => (
                  <td
                    key={col.key}
                    className={`py-3.5 align-middle ${
                      idx === 0 ? 'pl-5 pr-3' : idx === columns.length - 1 ? 'pl-3 pr-5' : 'px-3'
                    } ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.className || ''}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pageSize && pageSize > 0 && sortedData.length > effectivePageSize && (
        <div className="flex items-center justify-between gap-3 border-t border-rule bg-paper-2/50 px-5 py-2.5 text-xs text-muted">
          <span className="font-mono tabular-nums">
            {currentPage * pageSize + 1} to {Math.min(sortedData.length, (currentPage + 1) * pageSize)} of{' '}
            {sortedData.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={currentPage === 0}
              aria-label="Previous page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-input border border-rule bg-surface text-ink hover:bg-paper-2 disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="min-w-[4ch] text-center font-mono tabular-nums">
              {currentPage + 1}/{totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={currentPage >= totalPages - 1}
              aria-label="Next page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-input border border-rule bg-surface text-ink hover:bg-paper-2 disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
