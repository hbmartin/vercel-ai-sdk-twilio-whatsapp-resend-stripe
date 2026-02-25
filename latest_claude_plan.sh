#!/bin/bash

LATEST=$(ls -t ~/.claude/plans/*.md | head -1)
cp "$LATEST" .

BASENAME=$(basename "$LATEST")
TITLE=$(head -1 "$BASENAME" | sed 's/^#*[[:space:]]*//' | sed 's/[[:space:]]*$//')

NEWNAME="Claude Plan - $TITLE.md"
mv "$BASENAME" "$NEWNAME"

open "$NEWNAME"
