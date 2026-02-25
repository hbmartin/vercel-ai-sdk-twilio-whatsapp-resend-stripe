"use client";

import {
	Pagination,
	PaginationContent,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
} from "@/components/ui/pagination";
import { getPaginationRange } from "@/hooks/pagination-range";

interface PaginationControlsProps {
	page: number;
	totalPages: number;
	onPageChange: (page: number) => void;
}

export function PaginationControls({
	page,
	totalPages,
	onPageChange,
}: PaginationControlsProps) {
	if (totalPages <= 1) {
		return null;
	}

	return (
		<Pagination>
			<PaginationContent>
				<PaginationItem>
					<PaginationPrevious
						disabled={page === 1}
						onClick={() => onPageChange(page - 1)}
					/>
				</PaginationItem>
				{getPaginationRange(page, totalPages).map((pageNum) => (
					<PaginationItem key={pageNum}>
						<PaginationLink
							isActive={pageNum === page}
							onClick={() => onPageChange(pageNum)}
						>
							{pageNum}
						</PaginationLink>
					</PaginationItem>
				))}
				<PaginationItem>
					<PaginationNext
						disabled={page === totalPages}
						onClick={() => onPageChange(page + 1)}
					/>
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	);
}
