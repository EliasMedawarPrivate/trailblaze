---
description: Scaffold an /ai-tests folder in the current project (Trailblaze)
argument-hint: "[project-dir]"
allowed-tools: Bash, Read, Write
---

Initialize Trailblaze in this project.

1. Read the Trailblaze skill (`skills/trailblaze/SKILL.md`) for the folder contract.
2. Run: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js" init --root ${1:-.}`
3. Confirm the `/ai-tests` tree was created and summarize what each folder is for.
4. Offer to draft a first spec under `ai-tests/specs/` from a natural-language test
   description the user provides, then run `/trailblaze-discover <id>`.
