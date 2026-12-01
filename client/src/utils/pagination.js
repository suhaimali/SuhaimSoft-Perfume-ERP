export const ROWS_PER_PAGE_OPTIONS = [10, 25, 50, 100, -1];

/**
 * Slices an array according to current page and rows-per-page (-1 means show all).
 */
export function paginateList(items, currentPage, rowsPerPage) {
  const list = Array.isArray(items) ? items : [];
  if (rowsPerPage === -1) {
    return {
      totalItems: list.length,
      totalPages: 1,
      safePage: 1,
      pagedItems: list,
      startIdx: list.length === 0 ? 0 : 1,
      endIdx: list.length,
    };
  }
  const perPage = Math.max(1, Number(rowsPerPage) || 10);
  const totalPages = Math.max(1, Math.ceil(list.length / perPage));
  const safePage = Math.min(Math.max(1, Number(currentPage) || 1), totalPages);
  const start = (safePage - 1) * perPage;
  const pagedItems = list.slice(start, start + perPage);
  return {
    totalItems: list.length,
    totalPages,
    safePage,
    pagedItems,
    startIdx: list.length === 0 ? 0 : start + 1,
    endIdx: Math.min(start + perPage, list.length),
  };
}
