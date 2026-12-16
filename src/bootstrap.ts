import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { APIError, ExecError, type Sprite } from "@fly/sprites";
import { sanitizeName } from "./config.js";
import { collectEvents } from "./output.js";
import { applyPolicies } from "./policy.js";
import { runtime } from "./runtime.js";
import { reconcileServices } from "./services.js";
import type { BootstrapResult } from "./types.js";

async function localRepository(pi: ExtensionAPI): Promise<string | undefined> {
  const result = await pi.exec("git", ["config", "--get", "remote.origin.url"], { cwd: runtime.localCwd });
  return result.code === 0 ? result.stdout.trim() || undefined : undefined;
}

async function existingSprite(name: string): Promise<Sprite | undefined> {
  try {
    return await runtime.getClient().getSprite(name);
  } catch (error) {
    if (error instanceof APIError && error.statusCode === 404) return undefined;
    throw error;
  }
}

// Create the leaf without -p under sudo so we never take ownership of an existing directory.
const ENSURE_DIR_SCRIPT = `set -e
if ! mkdir -p -- "$1" 2>/dev/null; then
  sudo -n mkdir -p -- "$(dirname -- "$1")"
  sudo -n mkdir -- "$1"
  if ! sudo -n chown -h -- "$(id -u):$(id -g)" "$1"; then
    sudo -n rmdir -- "$1"
    exit 1
  fi
fi
test -d "$1" && test -w "$1" && test -x "$1"`;

export async function ensureRemoteDir(sprite: Sprite, path: string): Promise<void> {
  try {
    await sprite.execFile("sh", ["-c", ENSURE_DIR_SCRIPT, "sh", path]);
  } catch (cause) {
    if (!(cause instanceof ExecError)) throw cause;
    throw new Error(`Cannot create or write to ${path} on ${sprite.name}. Check permissions or choose a writable remoteCwd. ${String(cause.stderr).trim()}`.trim(), { cause });
  }
}

async function hasGitCheckout(sprite: Sprite, remoteCwd: string): Promise<boolean> {
  try {
    const result = await sprite.execFile("test", ["-d", `${remoteCwd}/.git`]);
    return result.exitCode === 0;
  } catch {
    return false;
  }
}

async function refreshCiCheckout(sprite: Sprite, cwd: string, repository: string, branch: string): Promise<string> {
  const git = async (...args: string[]) => String((await sprite.execFile("git", args, { cwd })).stdout).trim();
  if (await git("config", "--get", "remote.origin.url") !== repository) {
    throw new Error(`CI checkout on ${sprite.name} has a different origin. Use a new CI Sprite.`);
  }
  if (await git("status", "--porcelain", "--untracked-files=normal", "--ignore-submodules=none")) {
    throw new Error(`CI checkout on ${sprite.name} is dirty. Save changes or use a new CI Sprite.`);
  }
  if (!await git("branch", "--show-current")) {
    throw new Error(`CI checkout on ${sprite.name} has a detached HEAD. Save it on a branch or use a new CI Sprite.`);
  }
  await git("check-ref-format", `refs/heads/${branch}`);
  try {
    await git("fetch", "--no-tags", "origin", `refs/heads/${branch}:refs/remotes/origin/${branch}`);
  } catch (cause) {
    throw new Error(`Cannot fetch origin/${branch} on ${sprite.name}. Check access and push the branch first.`, { cause });
  }
  const revision = await git("rev-parse", "--verify", "FETCH_HEAD^{commit}");
  await git("switch", "--no-overwrite-ignore", "--", branch);
  // A local branch ahead of origin also passes merge --ff-only ("already up to date").
  try {
    await git("merge-base", "--is-ancestor", "HEAD", revision);
  } catch (cause) {
    throw new Error(`Cannot fast-forward ${branch} on ${sprite.name}. Save local commits or use a new CI Sprite.`, { cause });
  }
  await git("merge", "--ff-only", "--no-autostash", "--no-overwrite-ignore", revision);
  return revision;
}

export async function bootstrapSprite(
  pi: ExtensionAPI,
  requestedName?: string,
  projectTrusted = runtime.projectTrusted,
  requestedRemoteCwd = runtime.remoteCwd,
  ci?: { branch: string | undefined },
): Promise<BootstrapResult> {
  const configuredName = requestedName || runtime.selectedName || runtime.config.sprite;
  const generatedName = `pi-${sanitizeName(runtime.localCwd.split("/").pop() || "project")}`;
  const name = sanitizeName(configuredName || generatedName);
  if (!name) throw new Error("Unable to determine a valid Sprite name.");
  const remoteCwd = requestedRemoteCwd;
  const config = runtime.config.bootstrap || {};
  if ((config.commands?.length || 0) > 0 && !projectTrusted) {
    throw new Error("Refusing to run bootstrap.commands because this project is not trusted.");
  }

  const repository = config.repository || await localRepository(pi);
  const branch = ci && repository ? ci.branch : config.branch;
  if (ci && repository && !branch) {
    throw new Error("CI requires a current Git branch. Check out a pushed branch or set bootstrap.branch.");
  }
  const report: string[] = [];
  let sprite = await existingSprite(name);
  if (!sprite) {
    sprite = await runtime.getClient().createSprite(name, { runtime: "dev", waitForCapacity: true });
    report.push(`created ${name}`);
  } else {
    report.push(`using ${name}`);
  }

  await ensureRemoteDir(sprite, remoteCwd);

  if (repository && !(await hasGitCheckout(sprite, remoteCwd))) {
    const args = ["clone"];
    if (branch) args.push("--branch", branch);
    args.push("--", repository, remoteCwd);
    await sprite.execFile("git", args, { maxBuffer: 8 * 1024 * 1024 });
    report.push(`cloned ${repository}`);
  } else if (!repository) {
    report.push("created workspace directory (no git remote configured)");
  } else {
    report.push("git checkout already present");
  }

  let revision: string | undefined;
  if (ci && repository && branch) {
    revision = await refreshCiCheckout(sprite, remoteCwd, repository, branch);
    report.push(`origin/${branch} at ${revision}`);
  } else if (config.branch && await hasGitCheckout(sprite, remoteCwd)) {
    await sprite.execFile("git", ["checkout", config.branch], { cwd: remoteCwd });
    report.push(`checked out ${config.branch}`);
  }

  for (const command of config.commands || []) {
    const result = await sprite.exec(command, { cwd: remoteCwd, maxBuffer: 16 * 1024 * 1024 });
    report.push(`setup: ${command} (${result.exitCode})`);
  }

  if (revision) {
    const head = await sprite.execFile("git", ["rev-parse", "HEAD"], { cwd: remoteCwd });
    if (String(head.stdout).trim() !== revision) throw new Error(`CI expected ${revision} after setup on ${name}.`);
    const status = await sprite.execFile("git", ["status", "--porcelain", "--untracked-files=no", "--ignore-submodules=untracked"], { cwd: remoteCwd });
    if (String(status.stdout).trim()) {
      throw new Error(`CI checkout on ${name} has tracked changes after setup. Inspect the checkout and fix the setup commands before retrying.`);
    }
  }

  const policies = await applyPolicies(sprite, runtime.config.policy);
  if (policies.length) report.push(`applied policies: ${policies.join(", ")}`);

  const serviceEvents = await reconcileServices(sprite, config.services || []);
  if (serviceEvents.length) report.push(...serviceEvents.map((line) => `service: ${line}`));

  if (config.checkpoint !== false) {
    const before = new Set((await sprite.listCheckpoints()).map((item) => item.id));
    await collectEvents(await sprite.createCheckpoint(`pi-sprites bootstrap: ${remoteCwd}`));
    const checkpoint = (await sprite.listCheckpoints())
      .filter((item) => !before.has(item.id))
      .sort((a, b) => b.createTime.getTime() - a.createTime.getTime())[0];
    if (checkpoint) {
      report.push(`checkpoint ${checkpoint.id}`);
    }
  }

  return { sprite, remoteCwd, report };
}
