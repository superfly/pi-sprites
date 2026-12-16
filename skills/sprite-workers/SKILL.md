---
name: sprite-workers
description: Distributes independent shell tasks or Pi prompts across persistent Sprite workers. Use for parallel tests, investigations, reviews, or multi-agent work.
---

# Sprite Workers

Call `sprite_workers` with 1–16 independent `tasks` and an optional worker `count`. Workers run concurrently, but each worker runs its assigned tasks sequentially in the same persistent workspace. Specify the expected output per task. Do not rely on another worker's edits or a pristine checkout between tasks.

The pool provisions its own SDK targets without changing selection. If the tool is inactive, the user can run `/sprite-workers shell "task" "task"` or the `agent` equivalent. Inside S2, use `/.sprite/bin/sprite-env discover` and granted services or `sprite.exec` for direct work on existing peers.

- `mode: "shell"` runs each task as a shell command.
- `mode: "agent"` sends each task to the configured `workers.agentCommand` over stdin.

Agent mode requires Pi and its model authentication to be available inside each worker. Prefer a Sprite Connector or another policy-controlled provider configuration over copying long-lived model keys into worker environments.

Workers are retained unless `workers.cleanup` applies. Summarize results by task and worker and call out failures.
