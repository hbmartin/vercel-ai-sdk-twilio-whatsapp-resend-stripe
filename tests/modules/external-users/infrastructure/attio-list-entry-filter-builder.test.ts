import { createListId, filters } from "attio-ts-sdk";
import { describe, expect, it } from "vitest";
import { buildStatusListEntryFilter } from "@/modules/external-users/infrastructure/attio-list-entry-filter-builder";

describe("buildStatusListEntryFilter", () => {
	it("builds a status-only list entry filter", () => {
		const listId = createListId("list-123");

		const filter = buildStatusListEntryFilter({
			listId,
			statusId: "status-1",
			statusAttributeSlug: "target",
		});

		expect(filter).toEqual({
			target: { $eq: "status-1" },
		});
	});

	it("trims search and composes status + search filters", () => {
		const listId = createListId("list-123");

		const filter = buildStatusListEntryFilter({
			listId,
			statusId: "status-1",
			statusAttributeSlug: "target",
			search: "  alice  ",
		});

		expect(filter).toEqual({
			$and: [
				{
					target: { $eq: "status-1" },
				},
				{
					$or: [
						{
							path: [
								["list-123", "parent_record"],
								["people", "name"],
							],
							constraints: {
								full_name: { $contains: "alice" },
							},
						},
						{
							path: [
								["list-123", "parent_record"],
								["people", "email_addresses"],
							],
							constraints: {
								email_address: { $contains: "alice" },
							},
						},
						{
							path: [
								["list-123", "parent_record"],
								["people", "phone_numbers"],
							],
							constraints: {
								phone_number: { $contains: "alice" },
							},
						},
						{
							path: [
								["list-123", "parent_record"],
								["people", "record_id"],
							],
							constraints: {
								value: "alice",
							},
						},
					],
				},
			],
		});
	});

	it("matches sdk helper output for path-based search filters", () => {
		const listId = createListId("list-123");
		const search = "alice";

		const filter = buildStatusListEntryFilter({
			listId,
			statusId: "status-1",
			statusAttributeSlug: "target",
			search,
		});

		const expectedNamePath = filters.path(
			[
				[listId, "parent_record"],
				["people", "name"],
			],
			{
				full_name: { $contains: search },
			},
		);
		const expectedEmailPath = filters.path(
			[
				[listId, "parent_record"],
				["people", "email_addresses"],
			],
			{
				email_address: { $contains: search },
			},
		);
		const expectedPhonePath = filters.path(
			[
				[listId, "parent_record"],
				["people", "phone_numbers"],
			],
			{
				phone_number: { $contains: search },
			},
		);

		expect(filter).toMatchObject({
			$and: [
				{
					target: { $eq: "status-1" },
				},
				{
					$or: expect.arrayContaining([
						expectedNamePath,
						expectedEmailPath,
						expectedPhonePath,
						{
							path: [
								["list-123", "parent_record"],
								["people", "record_id"],
							],
							constraints: { value: search },
						},
					]),
				},
			],
		});
	});

	it("returns status-only filter when search is whitespace", () => {
		const listId = createListId("list-123");

		const filter = buildStatusListEntryFilter({
			listId,
			statusId: "status-1",
			statusAttributeSlug: "target",
			search: "   ",
		});

		expect(filter).toEqual({
			target: { $eq: "status-1" },
		});
	});
});
