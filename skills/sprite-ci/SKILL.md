---
name: sprite-ci
description: Runs tests and builds in isolated Sprites. Use for branch CI or retaining failed environments for diagnosis.
---

# Sprite CI

Call `sprite_ci` with an optional `command` override. CI provisions its own SDK target without changing selection. If the tool is inactive, the user can run `/sprite-ci [command]` directly. Project configuration requires trust.

With a Git source, CI refreshes the checkout from the pushed branch. An explicit `bootstrap.branch` in `.pi/sprites.json` takes precedence. Without a source, CI runs in the existing workspace. Unpushed commits and working-tree edits are not uploaded. Report which revision was checked when known; do not claim local edits passed or push them without approval.

On failure, report:

- Sprite name.
- Command and exit code.
- Concise stdout and stderr evidence.
- Whether the report confirms a failure checkpoint and whether cleanup ran.
- If retained, how the user can select it with `/sprite-use <name>` for investigation.

Do not destroy a failed CI Sprite unless the user asks or `ci.cleanup` explicitly says `always`. Prefer one focused CI command per call; use Sprite workers for independent parallel checks.
