---
description: Split independent work across persistent Sprite workers and synthesize results
---

Worker request: $ARGUMENTS

Follow the sprites and sprite-workers skills. Split the request into independent tasks with explicit outputs. Run them through `sprite_workers` with conservative concurrency. If inactive, give the user the corresponding `/sprite-workers` command. Tasks run sequentially on each persistent worker and concurrently across workers.

Summarize agreements, conflicts, failures by worker, and concrete next actions. Preserve workers unless cleanup is configured.
