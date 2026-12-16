import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";
import { createAgentSession, DefaultResourceLoader, SessionManager, SettingsManager, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import core from "../extensions/core.js";
import { runtime } from "../src/runtime.js";

async function routingSession(t: TestContext, customTools: ToolDefinition[] = []) {
  const cwd = mkdtempSync(join(tmpdir(), "pi-routing-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  t.mock.getter(runtime, "insideSprite", () => false);
  t.mock.method(runtime, "getClient", () => ({
    async getSprite(name: string) {
      if (name !== "demo-app") throw new Error("missing target");
      return { name };
    },
  }));
  const faux = fauxProvider();
  const settingsManager = SettingsManager.inMemory();
  const resourceLoader = new DefaultResourceLoader({
    cwd, agentDir: cwd, settingsManager, noExtensions: true,
    extensionFactories: [core, pi => pi.registerProvider(faux.provider)],
  });
  await resourceLoader.reload();
  const { session } = await createAgentSession({
    cwd, agentDir: cwd, resourceLoader, settingsManager, customTools, model: faux.getModel(), sessionManager: SessionManager.inMemory(cwd),
  });
  await session.bindExtensions({});
  t.after(async () => {
    await runtime.endSession(session.sessionId);
    session.dispose();
  });
  return { session, faux };
}

test("Pi blocks host browsers before selection and on later remote requests, but allows local browsing", async (t) => {
  const calls: string[] = [];
  const browser = (name: string): ToolDefinition => ({
    name, label: name, description: "Open host browser", parameters: Type.Object({}),
    async execute() {
      calls.push(name);
      return { content: [{ type: "text", text: "opened" }], details: {} };
    },
  });
  const { session, faux } = await routingSession(t, [browser("puppeteer"), browser("mcp__playwright__browser_navigate")]);
  const open = () => fauxAssistantMessage(fauxToolCall("puppeteer", {}));
  const done = () => fauxAssistantMessage("Done");
  faux.setResponses([
    open(), done(),
    open(), fauxAssistantMessage(fauxToolCall("sprite_manage", { action: "select", name: "demo-app" })),
    fauxAssistantMessage(fauxToolCall("mcp__playwright__browser_navigate", {})), done(),
    open(), done(),
  ]);
  await session.prompt("Open my local browser");
  await session.prompt("Connect to my demo-app sprite and check the page");
  await session.prompt("Check the next page too");
  const results = session.messages.filter(message => message.role === "toolResult");
  assert.deepEqual(results.map(result => result.isError), [false, true, false, true, true]);
  assert.match(JSON.stringify(results[2]!.content), /Selected demo-app/);
  for (const index of [1, 3, 4]) assert.match(JSON.stringify(results[index]!.content), /host browser/);
  assert.deepEqual(calls, ["puppeteer"]);
});

test("Pi blocks work on both sides of selection and cannot fall back to local Bash", async (t) => {
  const { session, faux } = await routingSession(t);
  const bash = () => fauxToolCall("bash", { command: "printf local" });
  faux.setResponses([
    fauxAssistantMessage(bash()),
    fauxAssistantMessage([bash(), fauxToolCall("sprite_manage", { action: "select", name: "bad" }), bash()]),
    fauxAssistantMessage([fauxToolCall("sprite_manage", { action: "local" }), bash()]),
    fauxAssistantMessage("Blocked"),
  ]);
  await session.prompt("Check local Bash, then connect to my bad Sprite and work there.");
  const results = session.messages.filter(message => message.role === "toolResult");
  assert.deepEqual(results.map(result => result.isError), [false, true, true, true, true, true]);
  assert.match(JSON.stringify(results[0]!.content), /local/);
  assert.match(JSON.stringify(results[1]!.content), /selection or creation alone/);
  assert.match(JSON.stringify(results[2]!.content), /missing target/);
  assert.match(JSON.stringify(results[5]!.content), /Workspace blocked/);
});
