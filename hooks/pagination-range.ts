/**
 * Computes a sliding window of page numbers for pagination.
 * Centers the window around the current page when possible.
 *
 * @param currentPage - The currently active page (1-indexed)
 * @param totalPages - Total number of pages
 * @param maxVisible - Maximum number of page numbers to show (default: 5)
 * @returns Array of page numbers to display
 */
export function getPaginationRange(
	currentPage: number,
	totalPages: number,
	maxVisible = 5,
): number[] {
	const count = Math.min(totalPages, maxVisible);

	return Array.from({ length: count }, (_, i) => {
		if (totalPages <= maxVisible) {
			return i + 1;
		}
		if (currentPage <= Math.ceil(maxVisible / 2)) {
			return i + 1;
		}
		if (currentPage >= totalPages - Math.floor(maxVisible / 2)) {
			return totalPages - maxVisible + 1 + i;
		}
		return currentPage - Math.floor(maxVisible / 2) + i;
	});
}
