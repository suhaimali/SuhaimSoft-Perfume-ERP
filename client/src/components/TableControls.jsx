import React from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { ROWS_PER_PAGE_OPTIONS } from '../utils/pagination';

/**
 * Standardized meta bar rendered inside filter toolbars (count & reset button).
 */
export function TableMetaRow({
  showingCount,
  totalCount,
  itemLabel = 'records',
  activeFiltersCount = 0,
  onResetFilters,
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          Showing <strong className="text-slate-800">{showingCount}</strong> of{' '}
          <strong className="text-slate-800">{totalCount}</strong> {itemLabel}
        </span>
        {activeFiltersCount > 0 && (
          <>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-800 border border-slate-300">
              {activeFiltersCount} active filter{activeFiltersCount > 1 ? 's' : ''}
            </span>
            {onResetFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="text-xs text-rose-600 hover:underline flex items-center space-x-1 font-medium cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Filters</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Standardized table footer bar rendered inside table containers (row range, rows-per-page selector, and pagination).
 */
export function TablePagination({
  safePage,
  totalPages,
  totalItems,
  rowsPerPage,
  onPageChange,
  onRowsPerPageChange,
  selectId = 'table-rows-per-page',
}) {
  if (!totalItems) return null;

  const showPager = rowsPerPage !== -1 && totalPages > 1;
  const visiblePages = showPager
    ? Array.from({ length: totalPages }, (_, i) => i + 1).filter(
        (p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1
      )
    : [];

  const startRow = rowsPerPage === -1 ? 1 : (safePage - 1) * rowsPerPage + 1;
  const endRow = rowsPerPage === -1 ? totalItems : Math.min(safePage * rowsPerPage, totalItems);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 text-xs text-slate-500 bg-slate-50">
      <span>
        Showing <strong className="text-slate-800">{startRow}</strong>–<strong className="text-slate-800">{endRow}</strong> of{' '}
        <strong className="text-slate-800">{totalItems}</strong>
      </span>

      <div className="flex flex-wrap items-center gap-3">
        {onRowsPerPageChange && (
          <div className="flex items-center space-x-1.5">
            <label htmlFor={selectId} className="text-[11px] text-slate-500 cursor-pointer">
              Rows:
            </label>
            <select
              id={selectId}
              name="rowsPerPage"
              value={rowsPerPage}
              onChange={(e) => onRowsPerPageChange(Number(e.target.value))}
              className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-semibold focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              {ROWS_PER_PAGE_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n === -1 ? 'All' : n}
                </option>
              ))}
            </select>
          </div>
        )}

        {showPager && (
          <div className="flex items-center space-x-1">
            <button
              type="button"
              aria-label="Previous page"
              disabled={safePage <= 1}
              onClick={() => onPageChange(Math.max(1, safePage - 1))}
              className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer flex items-center space-x-0.5"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            {visiblePages.map((page, idx) => (
              <React.Fragment key={page}>
                {idx > 0 && visiblePages[idx - 1] !== page - 1 && (
                  <span className="px-1 text-slate-400">...</span>
                )}
                <button
                  type="button"
                  aria-label={`Go to page ${page}`}
                  onClick={() => onPageChange(page)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    safePage === page
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {page}
                </button>
              </React.Fragment>
            ))}

            <button
              type="button"
              aria-label="Next page"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
              className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer flex items-center space-x-0.5"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
