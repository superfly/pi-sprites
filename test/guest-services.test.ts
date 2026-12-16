import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionToolContext, ToolDefinition } from "@earendil-works/pi-coding-agent";
import policy from "../extensions/policy.js";
import services from "../extensions/services.js";
import { runtime } from "../src/runtime.js";

function setup(t: TestContext, remote?: object) {
  const calls: string[][] = [];
  const commands = new Map<string, Parameters<ExtensionAPI["registerCommand"]>[1]>();
  const tools = new Map<string, ToolDefinition>();
  const service = { desired_state: "running", endpoint: { protocol: "http", port: 8080 },
    process: { env: { KEY: "private" }, argv: ["private"] } };
  const replies: Record<string, unknown> = {
    "services list": { services: { web: service } },
    "services get web": { service },
    "policy network get": { rules: [{ include: "defaults" }] },
    "policy privileges get": { profile: "minimal" },
  };
  const pi: Pick<ExtensionAPI, "on" | "registerCommand" | "registerTool" | "exec"> = {
    on: () => () => {},
    registerCommand: (name, command) => commands.set(name, command),
    registerTool: (tool) => tools.set(tool.name, tool as ToolDefinition),
    async exec(cli, args) {
      assert.match(cli, /(^|\/)sprite-env$/);
      calls.push(args);
      return { code: 0, killed: false, truncated: false, stdout: JSON.stringify(replies[args.join(" ")] ?? {}), stderr: "" };
    },
  };
  services(pi as ExtensionAPI);
  policy(pi as ExtensionAPI);
  let message = "";
  const ctx = {
    cwd: "/project", isProjectTrusted: () => true,
    ui: { notify: (text: string) => { message = text; }, confirm: async () => false },
  } as unknown as ExtensionToolContext & ExtensionCommandContext;
  t.mock.method(runtime, "localGuest", () => !remote);
  t.mock.method(runtime, "ensureConfigured", () => {});
  t.mock.method(runtime, "sprite", () => remote ?? assert.fail("guest must not use SDK"));
  const previous = runtime.config;
  runtime.config = {};
  t.after(() => { runtime.config = previous; });
  return {
    calls,
    async command(name: string, input = "") {
      await commands.get(name)!.handler(input, ctx);
      return message;
    },
    async tool(name: string, params: Record<string, unknown>) {
      const result = await tools.get(name)!.execute("id", params, undefined, undefined, ctx);
      const first = result.content[0];
      assert.ok(first?.type === "text");
      return first.text;
    },
  };
}

test("guest service commands and tools omit process secrets and pass literal argv", async (t) => {
  const { calls, command, tool } = setup(t);
  const list = await command("sprite-services");
  assert.match(list, /web.*running.*http:8080/);
  assert.doesNotMatch(list, /private/);
  assert.equal(await tool("sprite_service", { action: "get", name: "web" }), list);
  await command("sprite-service", 'create worker node "a b,c.js"');
  await tool("sprite_service", { action: "create", name: "api", command: "npm", args: ["run", "dev", "--port", "80"],
    dir: "/app", needs: ["db"], env: { MODE: "single" }, httpPort: 80 });
  await command("sprite-service", "restart api");
  await tool("sprite_service", { action: "logs", name: "api", lines: 20 });
  assert.equal(await command("sprite-service", "delete api"), "Cancelled.");
  assert.deepEqual(calls, [
    ["services", "list"], ["services", "get", "web"],
    ["services", "create", "worker", "--dir", "/project", "--", "node", "a b,c.js"],
    ["services", "create", "api", "--dir", "/app", "--http-port", "80", "--needs", "db", "--env", "MODE=single", "--", "npm", "run", "dev", "--port", "80"],
    ["services", "restart", "api"], ["services", "logs", "api", "--lines", "20"],
  ]);
});

test("guest service creation rejects comma-split environment entries before calling S2", async (t) => {
  const { calls, tool } = setup(t);
  for (const value of ["a,b", "a,OTHER=b"]) {
    await assert.rejects(tool("sprite_service", { action: "create", name: "api", command: "node", env: { MODE: value } }), /cannot contain commas/);
  }
  assert.deepEqual(calls, []);
});

test("guest reconciliation only creates missing services", async (t) => {
  const { calls, tool } = setup(t);
  runtime.config.bootstrap = { services: [{ name: "web", cmd: "old" }, { name: "worker", cmd: "run" }] };
  await tool("sprite_service", { action: "reconcile" });
  assert.deepEqual(calls, [["services", "list"], ["services", "create", "worker", "--", "run"]]);
});

test("guest policy reads and updates use sprite-env, preserving rules and confirmation", async (t) => {
  const { calls, command, tool } = setup(t);
  const result = JSON.parse(await tool("sprite_policy", { action: "get" }));
  assert.equal(result.privileges.profile, "minimal");
  assert.match(result.resources, /not supported/);
  assert.equal(await command("sprite-policy", "unrestricted"), "Cancelled.");
  await command("sprite-policy", "deny example.org");
  assert.deepEqual(calls, [
    ["policy", "network", "get"], ["policy", "privileges", "get"], ["policy", "network", "get"],
    ["policy", "network", "set", JSON.stringify({ rules: [{ include: "defaults" }, { domain: "example.org", action: "deny" }] })],
  ]);
});

test("remote S2 reports removed resource policies without masking other SDK errors", async (t) => {
  let status = 410;
  const { calls, tool } = setup(t, {
    getNetworkPolicy: async () => ({ rules: [] }),
    getPrivilegesPolicy: async () => ({ profile: "standard" }),
    getResourcesPolicy: async () => { throw new Error(`Failed to get resources policy (status ${status})`); },
  });
  const get = () => tool("sprite_policy", { action: "get" });
  const result = JSON.parse(await get());
  assert.match(result.resources, /not supported/);
  assert.equal(result.privileges.profile, "standard");
  status = 403;
  await assert.rejects(get(), /403/);
  assert.deepEqual(calls, []);
});

test("guest policy rejects resources before any writes", async (t) => {
  const { calls, command, tool } = setup(t);
  runtime.config.policy = { network: { rules: [] }, privileges: { profile: "minimal" }, resources: {} };
  await assert.rejects(tool("sprite_policy", { action: "apply_config" }), /not supported/);
  assert.match(await command("sprite-policy", "apply"), /not supported/);
  assert.equal(calls.length, 0);
  delete runtime.config.policy.resources;
  await tool("sprite_policy", { action: "apply_config" });
  assert.deepEqual(calls, [["policy", "network", "set", '{"rules":[]}'], ["policy", "privileges", "set", '{"profile":"minimal"}']]);
});
