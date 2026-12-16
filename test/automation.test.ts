import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { ExecError, type SpritesClient } from "@fly/sprites";
import { bootstrapSprite } from "../src/bootstrap.js";
import { runCi } from "../src/ci.js";
import { runtime } from "../src/runtime.js";
import { runWorkers, workerPrefix } from "../src/workers.js";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=CI", "-c", "user.email=ci@example.org", "-c", "commit.gpgsign=false", ...args],
    { cwd, encoding: "utf8", stdio: "pipe" }).trim();
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "automation-"));
  const local = join(root, "project");
  const remote = join(root, "sprite");
  const origin = join(root, "origin.git");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, "init", "-b", "main", local);
  runtime.beginSession(root, local, false);
  t.after(() => runtime.endSession(root));
  runtime.remoteCwd = remote;
  runtime.config = { bootstrap: { checkpoint: false } };
  const pi = {
    exec: async (file: string, args: string[]) => {
      const result = spawnSync(file, args, { cwd: local, encoding: "utf8" });
      return { code: result.status, stdout: result.stdout };
    },
  } as unknown as ExtensionAPI;
  const commands: string[] = [];
  const env = { ...process.env };
  const client = {
    getSprite: async (name: string) => ({
      name,
      execFile: async (file: string, args: string[], options?: { cwd?: string }) => {
        const { status, stderr, stdout, error } = spawnSync(file, args, { cwd: options?.cwd ?? root, env, encoding: "utf8" });
        if (error) throw error;
        if (status !== 0) throw new ExecError("failed", { exitCode: status ?? 1, stderr, stdout });
        return { stdout, stderr, exitCode: status };
      },
      exec: async (command: string) => {
        commands.push(command);
        return { stdout: execFileSync("sh", ["-c", command], { cwd: remote }), stderr: "", exitCode: 0 };
      },
    }),
  };
  t.mock.method(runtime, "getClient", () => client as unknown as SpritesClient);
  return { pi, local, remote, origin, commands, root, env };
}

test("workspace creation retries with noninteractive sudo only when needed", async (t) => {
  const { pi, root, env } = fixture(t);
  const workspace = join(root, "protected", "app $(echo wrong)");
  const log = join(root, "calls");
  // Simulate a protected parent without requiring elevated privileges in CI.
  writeFileSync(join(root, "mkdir"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(root, "sudo"), `#!/bin/sh
test "$1" = -n || exit 1
shift
echo "$@" >> "$LOG"
test "$DENY" != "$1" || exit 1
PATH=/usr/bin:/bin exec "$@"
`, { mode: 0o755 });
  env.PATH = `${root}:/usr/bin:/bin`;
  env.LOG = log;
  const run = () => bootstrapSprite(pi, "workspace", true, workspace);
  for (const command of ["mkdir", "chown"]) {
    env.DENY = command;
    await assert.rejects(run(), /choose a writable remoteCwd/);
    assert.equal(existsSync(workspace), false, `workspace left behind after denied ${command}`);
  }
  delete env.DENY;
  await run();
  writeFileSync(join(workspace, "marker"), "ok");
  assert.ok(readFileSync(log, "utf8").includes(`chown -h -- ${process.getuid!()}:${process.getgid!()} ${workspace}`));
  rmSync(join(root, "mkdir"));
  rmSync(log);
  await run();
  assert.equal(existsSync(log), false);
});

test("bootstrap stops before setup for an existing read-only workspace", { skip: process.getuid?.() === 0 }, async (t) => {
  const { pi, remote, commands } = fixture(t);
  mkdirSync(remote, { mode: 0o555 });
  runtime.config.bootstrap = { checkpoint: false, commands: ["echo setup"] };
  await assert.rejects(bootstrapSprite(pi, "workspace", true), /choose a writable remoteCwd/);
  assert.deepEqual(commands, []);
});

function checkout(t: TestContext) {
  const state = fixture(t);
  const { local, origin } = state;
  git(local, "commit", "--allow-empty", "-m", "main");
  git(local, "clone", "--bare", local, origin);
  git(local, "remote", "add", "origin", origin);
  git(local, "switch", "-c", "feature/test");
  const publish = (value: string) => {
    writeFileSync(join(local, "value"), value);
    git(local, "add", "value");
    git(local, "commit", "-m", value);
    git(origin, "fetch", local, "feature/test:feature/test");
  };
  publish("first");
  return { ...state, publish };
}

test("CI follows the pushed branch before setup; ordinary bootstrap does not refresh it", async (t) => {
  const { pi, remote, local, publish } = checkout(t);
  const first = await runCi(pi, "cat value");
  assert.equal(first.stdout, "first");
  assert.match(first.sprite, /^pi-ci-project-feature-test-[a-f0-9]{12}$/);
  publish("second");
  writeFileSync(join(local, "value"), "local only");
  git(local, "commit", "-am", "unpushed");
  await bootstrapSprite(pi, first.sprite);
  assert.equal(readFileSync(join(remote, "value"), "utf8"), "first");
  runtime.config.bootstrap = { checkpoint: false, commands: ['test "$(cat value)" = second'] };
  const second = await runCi(pi, "cat value", undefined, true);
  assert.equal(second.sprite, first.sprite);
  assert.equal(second.stdout, "second");
  assert.ok(second.report.includes(`origin/feature/test at ${git(remote, "rev-parse", "HEAD")}`));
});

test("CI rejects detached HEAD without an explicit branch, and switches to a configured branch", async (t) => {
  const { pi, local } = checkout(t);
  assert.equal((await runCi(pi, "true", "retained")).sprite, "retained");
  git(local, "switch", "--detach");
  await assert.rejects(runCi(pi), /bootstrap.branch/);
  runtime.config.bootstrap = { checkpoint: false, branch: "main" };
  assert.equal((await runCi(pi, "git branch --show-current", "retained")).stdout.trim(), "main");
});

test("CI never falls back to a cached branch or a revision changed by setup", async (t) => {
  const { pi, origin, remote, commands } = checkout(t);
  await runCi(pi, "true");
  runtime.config.bootstrap = { checkpoint: false, commands: ["git switch -q main"] };
  const run = () => runCi(pi, "echo ci", undefined, true);
  await assert.rejects(run(), /after setup/);
  git(origin, "branch", "-D", "feature/test");
  await assert.rejects(run(), /Cannot fetch/);
  git(remote, "switch", "--detach");
  await assert.rejects(run(), /detached HEAD/);
  assert.deepEqual(commands, ["true", "git switch -q main"]);
});

test("CI stops before testing staged or unstaged setup edits even when HEAD is unchanged", async (t) => {
  const { pi, remote, commands } = checkout(t);
  for (const setup of ["echo changed > value", "echo changed > value && git add value"]) {
    runtime.config.bootstrap = { checkpoint: false, commands: [setup] };
    await assert.rejects(runCi(pi, "cat value", undefined, true), /tracked changes after setup/);
    assert.equal(commands.at(-1), setup);
    assert.equal(readFileSync(join(remote, "value"), "utf8"), "changed\n");
    git(remote, "restore", "--staged", "--worktree", "value");
  }
});

test("CI refuses dirty, ahead, divergent and mismatched checkouts before setup or tests", async (t) => {
  const { pi, remote, publish, commands } = checkout(t);
  await runCi(pi, "true");
  runtime.config.bootstrap = { checkpoint: false, commands: ["echo setup"] };
  const run = () => runCi(pi, "echo ci", undefined, true);
  writeFileSync(join(remote, "value"), "important");
  await assert.rejects(run(), /dirty/);
  assert.equal(readFileSync(join(remote, "value"), "utf8"), "important");
  git(remote, "commit", "-am", "keep");
  const head = git(remote, "rev-parse", "HEAD");
  await assert.rejects(run(), /fast-forward/);
  publish("second");
  await assert.rejects(run(), /fast-forward/);
  assert.equal(git(remote, "rev-parse", "HEAD"), head);
  git(remote, "remote", "set-url", "origin", "different");
  await assert.rejects(run(), /different origin/);
  assert.deepEqual(commands, ["true"]);
});

test("CI still runs in a workspace without an origin", async (t) => {
  const { pi } = fixture(t);
  assert.equal((await runCi(pi, "printf ok")).stdout, "ok");
});

test("CI distinguishes raw branches and same-basename projects even when the prefix fills the label", async (t) => {
  const { pi, local } = fixture(t);
  runtime.config.ci = { namePrefix: "A".repeat(64) };
  const name = async (branch: string) => {
    runtime.config.bootstrap = { checkpoint: false, branch };
    return (await runCi(pi, "true")).sprite;
  };
  const first = await name("feature/test");
  assert.match(first, /^a{35}-[a-f0-9]{12}$/);
  assert.notEqual(await name("feature-test"), first);
  runtime.localCwd = join(local, "other", "project");
  assert.notEqual(await name("feature/test"), first);
});

test("workers preserve numbered suffixes and serialize round-robin tasks in input order", async (t) => {
  const { pi } = fixture(t);
  runtime.config.workers = { namePrefix: "A".repeat(64), count: 10 };
  const active = new Set<string>();
  let peak = 0;
  const client = {
    getSprite: async (name: string) => ({
      name,
      execFile: async () => ({}),
      exec: async (task: string) => {
        assert.ok(!active.has(name));
        active.add(name);
        peak = Math.max(peak, active.size);
        if (task === "0") await new Promise((resolve) => setImmediate(resolve));
        else await Promise.resolve();
        active.delete(name);
        return { exitCode: 0, stdout: task, stderr: "" };
      },
    }),
  };
  t.mock.method(runtime, "getClient", () => client);
  const tasks = Array.from({ length: 16 }, (_, index) => String(index));
  const results = await runWorkers(pi, tasks, "shell");
  assert.equal(peak, 10);
  assert.deepEqual(results.map(({ stdout }) => stdout), tasks);
  const prefix = workerPrefix();
  results.forEach(({ sprite }, index) => {
    assert.ok(sprite.length <= 48);
    assert.equal(sprite, `${prefix}-${index % 10 + 1}`);
  });
  runtime.localCwd = join(runtime.localCwd, "other", "project");
  assert.notEqual(workerPrefix(), prefix);
  const other = await runWorkers(pi, tasks, "shell", 16);
  assert.equal(new Set(other.map(({ sprite }) => sprite)).size, 16);
  assert.match(other[15]!.sprite, /^a{32}-[a-f0-9]{12}-16$/);
});
