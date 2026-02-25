#!/usr/bin/env bash
set -euo pipefail

sessions_dir="${HOME}/.codex/sessions"

fail() {
	echo "Error: $1" >&2
	exit 1
}

if ! command -v jq >/dev/null 2>&1; then
	fail "jq is required but was not found in PATH."
fi

if [ ! -d "${sessions_dir}" ]; then
	fail "Sessions directory not found: ${sessions_dir}"
fi

latest_date_dir="$(find "${sessions_dir}" -mindepth 3 -maxdepth 3 -type d | sort | tail -n 1)"
if [ -z "${latest_date_dir}" ]; then
	fail "No session date directories found under ${sessions_dir}."
fi

latest_plan=""

while IFS= read -r file; do
	[ -f "${file}" ] || continue

	while IFS= read -r -d '' text; do
		while IFS= read -r -d '' plan_block; do
			latest_plan="${plan_block}"
		done < <(
			printf '%s' "${text}" |
				perl -0ne 'while (/(?:^|\R)<proposed_plan>\R([\s\S]*?)\R<\/proposed_plan>(?=\R|$)/g) { print $1, "\0" }'
		)
	done < <(
		jq -j '
			select(.type == "response_item" and .payload.type == "message" and .payload.role == "assistant")
			| .payload.content[]?
			| select(.type == "output_text")
			| .text, "\u0000"
		' "${file}"
	)
done < <(find "${latest_date_dir}" -type f -name '*.jsonl' | sort)

if [ -z "${latest_plan}" ]; then
	fail "No <proposed_plan> block found in ${latest_date_dir}."
fi

title="$(
	printf '%s' "${latest_plan}" |
		perl -0777 -ne 'if (/##\s*(.+?)(?:\r?\n|$)/s) { print $1; exit 0 } exit 1' ||
		true
)"
if [ -z "${title}" ]; then
	fail "Could not extract a title using the first \"##\" heading."
fi

safe_title="$(
	printf '%s' "${title}" |
		sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//' |
		sed -E 's/[\/:*?"<>|]/-/g'
)"
if [ -z "${safe_title}" ]; then
	fail "Title became empty after sanitization."
fi

output_file="$(pwd)/Codex Plan - ${safe_title}.md"
printf '%s\n' "${latest_plan}" >"${output_file}"

echo "Wrote ${output_file}"
open "${output_file}"

