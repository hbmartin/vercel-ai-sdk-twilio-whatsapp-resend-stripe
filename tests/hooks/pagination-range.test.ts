import { describe, expect, it } from "vitest";
import { getPaginationRange } from "@/hooks/pagination-range";

describe("getPaginationRange", () => {
	describe("with fewer pages than maxVisible", () => {
		it("returns all pages when totalPages is 1", () => {
			expect(getPaginationRange(1, 1)).toEqual([1]);
		});

		it("returns all pages when totalPages is 3", () => {
			expect(getPaginationRange(1, 3)).toEqual([1, 2, 3]);
			expect(getPaginationRange(2, 3)).toEqual([1, 2, 3]);
			expect(getPaginationRange(3, 3)).toEqual([1, 2, 3]);
		});

		it("returns all pages when totalPages equals maxVisible", () => {
			expect(getPaginationRange(3, 5)).toEqual([1, 2, 3, 4, 5]);
		});
	});

	describe("with more pages than maxVisible", () => {
		it("shows first 5 pages when currentPage is at start", () => {
			expect(getPaginationRange(1, 10)).toEqual([1, 2, 3, 4, 5]);
			expect(getPaginationRange(2, 10)).toEqual([1, 2, 3, 4, 5]);
			expect(getPaginationRange(3, 10)).toEqual([1, 2, 3, 4, 5]);
		});

		it("shows last 5 pages when currentPage is at end", () => {
			expect(getPaginationRange(10, 10)).toEqual([6, 7, 8, 9, 10]);
			expect(getPaginationRange(9, 10)).toEqual([6, 7, 8, 9, 10]);
			expect(getPaginationRange(8, 10)).toEqual([6, 7, 8, 9, 10]);
		});

		it("centers window around currentPage in middle", () => {
			expect(getPaginationRange(5, 10)).toEqual([3, 4, 5, 6, 7]);
			expect(getPaginationRange(6, 10)).toEqual([4, 5, 6, 7, 8]);
			expect(getPaginationRange(7, 10)).toEqual([5, 6, 7, 8, 9]);
		});

		it("handles edge case at transition from start to middle", () => {
			expect(getPaginationRange(4, 10)).toEqual([2, 3, 4, 5, 6]);
		});
	});

	describe("with custom maxVisible", () => {
		it("respects custom maxVisible of 3", () => {
			expect(getPaginationRange(1, 10, 3)).toEqual([1, 2, 3]);
			expect(getPaginationRange(5, 10, 3)).toEqual([4, 5, 6]);
			expect(getPaginationRange(10, 10, 3)).toEqual([8, 9, 10]);
		});

		it("respects custom maxVisible of 7", () => {
			expect(getPaginationRange(1, 20, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
			expect(getPaginationRange(10, 20, 7)).toEqual([7, 8, 9, 10, 11, 12, 13]);
			expect(getPaginationRange(20, 20, 7)).toEqual([
				14, 15, 16, 17, 18, 19, 20,
			]);
		});
	});

	describe("edge cases", () => {
		it("handles exactly 6 pages (just over default maxVisible)", () => {
			expect(getPaginationRange(1, 6)).toEqual([1, 2, 3, 4, 5]);
			expect(getPaginationRange(4, 6)).toEqual([2, 3, 4, 5, 6]);
			expect(getPaginationRange(6, 6)).toEqual([2, 3, 4, 5, 6]);
		});

		it("handles totalPages of 0", () => {
			expect(getPaginationRange(1, 0)).toEqual([]);
		});
	});
});
