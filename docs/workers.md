# Worker pool

The workers extension fans independent tasks across a persistent pool of isolated Sprites. It supports direct shell commands and Pi agent prompts.

## Commands

```text
/sprite-workers status
/sprite-workers shell "npm test" "npm run lint"
/sprite-workers agent "fix the failing test" "review the API changes"
```

Quote each task when it contains spaces. `status` lists the current project's pool for the configured worker prefix.

The model-facing `sprite_workers` tool accepts `mode`, a `tasks` array, and an optional `count` from 1 through 16.

## How tasks are assigned

The extension creates or reuses up to `count` worker Sprites named `<namePrefix>-<project>-<digest>-<index>`, bootstraps each, then assigns tasks round-robin. The 12-character digest includes the full prefix and absolute local project path, so same-named directories get separate pools. Only the readable part is shortened to fit the digest and index (1–16) within 48 characters.

**Upgrading or moving the project:** The next batch uses a new pool. Existing workers are not renamed or deleted. Use `/sprite list` to find older workers that no longer appear in `/sprite-workers status`.

Workers run in parallel, but each runs only one task at a time within a batch. With two workers, the first runs tasks 1 and 3 in sequence while the second runs tasks 2 and 4. Results follow input order regardless of completion order. Tasks assigned to the same worker share its filesystem. Avoid overlapping batches that target the same pool.

In `shell` mode, each task string runs through the Sprite shell in `remoteCwd`.

In `agent` mode, the task is written to the standard input of `workers.agentCommand`. The command runs through `/bin/bash -lc` and may continue for up to ten minutes after disconnect. Model credentials and Pi configuration must already be available inside each worker Sprite.

Workers use explicit Sprite handles. Provisioning or running them does not change the user's selected Sprite or redirect unrelated concurrent tools.

## Configuration

```json
{
  "workers": {
    "count": 3,
    "namePrefix": "pi-worker",
    "agentCommand": "pi -p --no-session",
    "cleanup": "never"
  }
}
```

- `count`: pool size, default 2 and maximum 16. It is capped at the number of tasks.
- `namePrefix`: worker Sprite prefix.
- `agentCommand`: required only for `agent` mode.
- `cleanup`: `never`, `on-success`, or `always`.

`on-success` destroys all worker Sprites only when every task succeeds. `always` destroys all workers after completion. `never` keeps the pool warm for reuse.

## Isolation and source state

Each worker has an independent filesystem. Workers do not see one another's changes and do not receive uncommitted local changes. Reused workers retain prior filesystem state; bootstrap does not reset an existing checkout. Tasks that require a pristine tree should clean it explicitly or use a unique prefix and lifecycle policy.

Use workers only for genuinely independent tasks. There is no automatic merge or result reconciliation beyond collecting exit codes, stdout, and stderr.
