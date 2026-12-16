# Retained CI

The CI extension bootstraps a dedicated branch-scoped Sprite, runs one shell command there, and retains the environment by default so failures can be inspected rather than disappearing with a transient CI runner.

## Command and model tool

```text
/sprite-ci [command]
```

With no argument, the command comes from `ci.command`, defaulting to `npm test`. The model-facing `sprite_ci` tool accepts optional `command` and `name` fields; the slash command generates the Sprite name automatically.

## Lifecycle

CI:

1. Generates `<namePrefix>-<project>-<branch>-<digest>` unless the tool supplies a name.
2. Runs [bootstrap](./bootstrap.md) against that Sprite, refreshing Git source **before** setup commands.
3. Executes the CI command in the bootstrapped remote workspace.
4. Creates an additional diagnostic checkpoint when the command fails.
5. Applies the configured cleanup policy.

The CI Sprite is an explicit target. Running CI does not select it and does not redirect concurrent reads, writes, shell commands, status rendering, or checkpoint hooks away from the user's current Sprite.

The 12-character digest includes the full prefix, absolute local project path and original branch name. This separates same-named directories and branches such as `feature/test` and `feature-test`. Only the readable part is shortened to fit the 48-character limit.

**Upgrading or moving the project:** Generated names change. Existing Sprites are not renamed or deleted. Use `/sprite list` to find them. To reuse one, supply its name to `sprite_ci`; explicit names are normalized as before, without adding a digest. The configured cleanup policy still applies.

## Which revision runs?

Push your changes first. CI uses `bootstrap.repository` or the local `origin` URL. It tests the tip of the **remote branch** named by `bootstrap.branch`, falling back to the current local branch name. Uncommitted files and unpushed commits are not uploaded. With a detached local HEAD, set `bootstrap.branch` explicitly. With no Git source, CI uses the workspace as ordinary bootstrap does, without fetching.

CI fetches the named branch, switches to it and only fast-forwards. The report includes the fetched commit ID. CI stops instead of using a stale checkout if the fetch fails, the origin URL differs, the tree has pending changes (including non-ignored untracked files), or the target branch has commits missing from the remote. Setup must leave HEAD at that commit with no staged or unstaged changes to tracked files. Setup can generate untracked files, but ignore generated output in Git to keep the checkout reusable. Inspect and save any work in the retained Sprite before retrying, or pass a fresh `name` to `sprite_ci`.

Ignored build outputs can persist between runs. Avoid simultaneous runs targeting the same Sprite.

## Configuration

```json
{
  "ci": {
    "command": "npm test",
    "namePrefix": "pi-ci",
    "cleanup": "never"
  }
}
```

Cleanup modes:

- `never` (default): retain every CI Sprite.
- `on-success`: destroy successful environments and retain failures.
- `always`: destroy the environment after any completed run.

Use `never` or `on-success` when post-failure inspection matters. A failure checkpoint is deleted with the Sprite when cleanup is `always`.

## Examples

```text
/sprite-ci
/sprite-ci npm run test:integration
/sprite use pi-ci-my-project-feature-x-9b03aa401f27 /workspace/my-project
```

Use the actual name from the CI report in `/sprite use`.
