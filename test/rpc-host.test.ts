import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import type { ServiceRequest, Sprite } from "@fly/sprites";
import { installRpcHost } from "../src/rpc-host.js";

test("RPC installation uses the remote user's home for the host and sessions", async () => {
  let script: string | undefined;
  let service: ServiceRequest | undefined;
  await installRpcHost({
    execFile: async (cmd: string) => ({ stdout: cmd === "printenv" ? "/home/user\n" : "/usr/bin/pi" }),
    filesystem: () => ({ mkdir: async () => {}, writeFile: async (path: string) => { script = path; } }),
    listServices: async () => [],
    createService: async (_name: string, config: ServiceRequest) => { service = config; return []; },
  } as unknown as Sprite);
  assert.equal(script, "/home/user/.local/share/pi-sprites/pi-rpc-host.mjs");
  assert.deepEqual(service?.args, [script]);
  assert.equal(service?.env?.PI_SESSION_DIR, "/home/user/.pi/sessions");
});

test("RPC host runtime is valid JavaScript", () => {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const result = spawnSync(process.execPath, ["--check", join(root, "runtime", "pi-rpc-host.mjs")], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});
