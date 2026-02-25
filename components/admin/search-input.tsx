"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";

interface SearchInputProps {
	initialValue: string | undefined;
	onSearch: (value: string) => void;
	placeholder?: string;
	debounceMs?: number;
}

export function SearchInput({
	initialValue,
	onSearch,
	placeholder = "Search...",
	debounceMs = 300,
}: SearchInputProps) {
	const [value, setValue] = useState(initialValue ?? "");
	const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(
		() => () => {
			if (debounceTimerRef.current) {
				clearTimeout(debounceTimerRef.current);
			}
		},
		[],
	);

	useEffect(() => {
		setValue(initialValue ?? "");
	}, [initialValue]);

	const handleChange = (newValue: string) => {
		setValue(newValue);

		if (debounceTimerRef.current) {
			clearTimeout(debounceTimerRef.current);
		}

		debounceTimerRef.current = setTimeout(() => {
			onSearch(newValue);
		}, debounceMs);
	};

	return (
		<div className="relative w-72">
			<Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
			<Input
				aria-label={placeholder || "Search"}
				className="pl-9"
				onChange={(e) => handleChange(e.target.value)}
				placeholder={placeholder}
				type="search"
				value={value}
			/>
		</div>
	);
}
