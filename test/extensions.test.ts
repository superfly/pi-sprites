import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionToolContext, ToolDefinition } from "@earendil-works/pi-coding-agent";
import { runtime } from "../src/runtime.js";
import bootstrap from "../extensions/bootstrap.js";
import checkpoints from "../extensions/checkpoints.js";
import ci from "../extensions/ci.js";
import core from "../extensions/core.js";
import policy from "../extensions/policy.js";
import rpcHost from "../extensions/rpc-host.js";
import services from "../extensions/services.js";
import workers from "../extensions/workers.js";

test("every extension registers without performing startup work", () => {
  const commands: string[] = [];
  const tools: string[] = [];
  const flags: string[] = [];
  const events: string[] = [];
  const fakePi = {
    registerCommand: (name: string) => commands.push(name),
    registerTool: (tool: { name: string }) => tools.push(tool.name),
    registerFlag: (name: string) => flags.push(name),
    on: (event: string) => events.push(event),
  } as unknown as ExtensionAPI;

  for (const extension of [core, checkpoints, services, policy, bootstrap, ci, workers, rpcHost]) {
    extension(fakePi);
  }

  assert.equal(new Set(commands).size, commands.length);
  for (const prompt of readdirSync(new URL("../prompts/", import.meta.url))) {
    assert.ok(!commands.includes(prompt.replace(/\.md$/, "")), `Shadowed prompt: ${prompt}`);
  }
  assert.equal(new Set(tools).size, tools.length);
  assert.ok(commands.includes("sprite"));
  assert.ok(commands.includes("sprite-rpc"));
  assert.ok(tools.includes("sprite_manage"));
  assert.ok(tools.includes("sprite_workers"));
  assert.deepEqual(flags.sort(), ["sprite", "sprite-cwd", "sprite-local"]);
  assert.ok(events.includes("tool_call"));
  assert.ok(events.includes("session_shutdown"));
});

test("named selection changes workspace reads but keeps registered Pi skills readable", async (t) => {
  t.mock.getter(runtime, "insideSprite", () => false);
  runtime.beginSession("selection", process.cwd(), false);
  t.after(() => runtime.endSession("selection"));
  const skill = fileURLToPath(new URL("../skills/sprites/SKILL.md", import.meta.url));
  const tools = new Map<string, ToolDefinition>();
  const commands = new Map<string, Parameters<ExtensionAPI["registerCommand"]>[1]>();
  const handlers = new Map<string, (event: object) => unknown>();
  const active = ["read", "puppeteer", "sprite_manage"];
  core({
    registerFlag() {}, registerCommand: commands.set.bind(commands),
    registerTool: (tool: ToolDefinition) => tools.set(tool.name, tool),
    getActiveTools: () => active,
    getAllTools: () => active.map(name => ({ name })),
    getCommands: () => [{ source: "skill", sourceInfo: { path: skill } }],
    on: handlers.set.bind(handlers),
  } as unknown as ExtensionAPI);
  const ctx = {
    cwd: process.cwd(), isProjectTrusted: () => false,
    ui: { setStatus() {}, notify() {}, theme: { fg() {} } },
  } as unknown as ExtensionToolContext & ExtensionCommandContext;
  const run = (name: string, input: object) => tools.get(name)!.execute("id", input, undefined, undefined, ctx);
  // Pi exposes the prompt options publicly, but not its renderer.
  const { normalizeBuildSystemPromptOptions, buildSystemPrompt, buildSystemPromptState } = await import(
    new URL("./core/system-prompt.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
  );
  const prompt = (): string => {
    const systemPromptOptions = normalizeBuildSystemPromptOptions({ cwd: process.cwd(), selectedTools: active });
    handlers.get("before_agent_start")!({ systemPromptOptions });
    return buildSystemPrompt(systemPromptOptions);
  };
  assert.match(prompt(), /sprite_manage.*select.*local Chrome/);
  t.mock.method(runtime, "getClient", () => ({
    async getSprite(name: string) { if (name !== "demo-app") throw new Error("missing"); },
  }));
  await assert.rejects(run("sprite_manage", { action: "select", name: "missing" }), /missing/);
  assert.equal(runtime.remoteEnabled(), false);
  await assert.rejects(run("bash", { command: "pwd" }), /Workspace blocked/);
  const systemPromptOptions = normalizeBuildSystemPromptOptions({ cwd: process.cwd(), selectedTools: active });
  handlers.get("before_agent_start")!({ systemPromptOptions });
  const head = { role: "system", ...buildSystemPromptState(systemPromptOptions) };
  await assert.rejects(run("sprite_manage", { action: "select", name: "demo-app" }), /Workspace blocked/);
  await commands.get("sprite-use")!.handler("demo-app /app", ctx);
  handlers.get("context_with_system")!({ messages: [head, { role: "user" }] });
  assert.equal(head.sections.cwd, "<cwd>\n/app\n</cwd>");
  assert.match(head.sections.pi_sprites, /demo-app:/);
  assert.doesNotMatch(head.sections.pi_sprites, /blocked/);
  assert.deepEqual(prompt().match(/<cwd>[\s\S]*?<\/cwd>/g), ["<cwd>\n/app\n</cwd>"]);
  assert.match(JSON.stringify((await run("read", { path: skill })).content), /name: sprites/);
  t.mock.method(runtime, "sprite", () => ({
    filesystem: () => ({ stat: async () => ({}), readFile: async () => Buffer.from("remote file") }),
  }));
  const remote = await run("read", { path: "/app/skills/sprites/SKILL.md" });
  assert.deepEqual(remote.content, [{ type: "text", text: "remote file" }]);

  await assert.rejects(run("sprite_manage", { action: "select", name: "missing" }), /missing/);
  assert.equal(runtime.selectedName, undefined);
  await assert.rejects(run("read", { path: skill }), /Workspace blocked/);
  const beforeCall = handlers.get("tool_call")!;
  assert.deepEqual(beforeCall({ toolName: "puppeteer" }), { block: true, reason: runtime.selectionFailure });
  assert.equal(beforeCall({ toolName: "sprite_manage" }), undefined);
  assert.deepEqual(handlers.get("user_bash")!({}), {
    result: { output: runtime.selectionFailure, exitCode: 1, cancelled: false, truncated: false },
  });
  await assert.rejects(run("sprite_manage", { action: "local" }), /Workspace blocked/);
  await commands.get("sprite-local")!.handler("", ctx);
  assert.equal(beforeCall({ toolName: "puppeteer" }), undefined);
  assert.equal(handlers.get("user_bash")!({}), undefined);
  assert.ok(prompt().includes(`<cwd>\n${process.cwd()}\n</cwd>`));
  t.mock.getter(runtime, "insideSprite", () => true);
  assert.ok(prompt().includes("/.sprite/bin/sprite-env discover"));
  await assert.rejects(run("sprite_manage", { action: "create" }), /name is required/);
  assert.equal(runtime.localGuest(), false);
  assert.equal(beforeCall({ toolName: "puppeteer" }) !== undefined, true);
});

test("S2 checkpoint inspection, confirmed undo and explicit restore use the guest local ID", async (t) => {
  t.mock.getter(runtime, "insideSprite", () => true);
  runtime.beginSession("undo", process.cwd(), false);
  t.after(() => runtime.endSession("undo"));
  const id = "cp:volume:v12";
  const checkpoint = { id, local_id: "v12" };
  let tool: ToolDefinition;
  const calls: string[][] = [];
  const commands = new Map<string, { handler: (input: string, ctx: ExtensionCommandContext) => Promise<void> }>();
  checkpoints({
    on() {}, registerTool(definition: ToolDefinition) { tool = definition; },
    registerCommand: commands.set.bind(commands),
    exec: async (_cli: string, args: string[]) => {
      calls.push(args);
      if (args[1] === "create") return { code: 0, stdout: JSON.stringify({ checkpoint_id: id, drives: [checkpoint] }) };
      if (args[1] === "list") return { code: 0, stdout: JSON.stringify({ checkpoints: [checkpoint] }) };
      assert.equal(args[2], "v12");
      return { code: 0, stdout: JSON.stringify({ checkpoint }) };
    },
  } as unknown as ExtensionAPI);
  let confirmed = false;
  const ctx = {
    cwd: process.cwd(), isProjectTrusted: () => false,
    ui: { confirm: async () => confirmed, notify: (msg: string, level: string) => assert.notEqual(level, "error", msg) },
  } as unknown as ExtensionCommandContext & ExtensionToolContext;
  await commands.get("sprite-checkpoint")!.handler("before v3", ctx);
  await commands.get("sprite-undo")!.handler("", ctx);
  assert.deepEqual(calls, [["checkpoint", "create", "--comment", "before v3"]]);
  confirmed = true;
  await commands.get("sprite-undo")!.handler("", ctx);
  assert.deepEqual(calls[1], ["checkpoint", "restore", "v12"]);
  await commands.get("sprite-restore")!.handler(id, ctx);
  assert.deepEqual(calls.slice(2), [["checkpoint", "list"], ["checkpoint", "restore", "v12"]]);
  const get = (id: string) => tool.execute("id", { action: "get", id }, undefined, undefined, ctx);
  await get("v12");
  assert.deepEqual(calls.at(-1), ["checkpoint", "get", "v12"]);
  await assert.rejects(get("cp:other:v12"), /not found/);
});
