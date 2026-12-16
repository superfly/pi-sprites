import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";
import { createAgentSession, DefaultResourceLoader, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import core from "../extensions/core.js";
import { runtime } from "../src/runtime.js";

test("Pi blocks work on both sides of selection and cannot fall back to local Bash", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-routing-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  t.mock.getter(runtime, "insideSprite", () => false);
  t.mock.method(runtime, "getClient", () => ({ async getSprite() { throw new Error("missing target"); } }));
  const faux = fauxProvider();
  const bash = () => fauxToolCall("bash", { command: "printf local" });
  faux.setResponses([
    fauxAssistantMessage(bash()),
    fauxAssistantMessage([bash(), fauxToolCall("sprite_manage", { action: "select", name: "bad" }), bash()]),
    fauxAssistantMessage([fauxToolCall("sprite_manage", { action: "local" }), bash()]),
    fauxAssistantMessage("Blocked"),
  ]);
  const settingsManager = SettingsManager.inMemory();
  const resourceLoader = new DefaultResourceLoader({
    cwd, agentDir: cwd, settingsManager, noExtensions: true,
    extensionFactories: [core, pi => pi.registerProvider(faux.provider)],
  });
  await resourceLoader.reload();
  const { session } = await createAgentSession({
    cwd, agentDir: cwd, resourceLoader, settingsManager, model: faux.getModel(), sessionManager: SessionManager.inMemory(cwd),
  });
  t.after(() => session.dispose());
  await session.prompt("Check local Bash, then connect to my bad Sprite and work there.");
  const results = session.messages.filter(message => message.role === "toolResult");
  assert.deepEqual(results.map(result => result.isError), [false, true, true, true, true, true]);
  assert.match(JSON.stringify(results[0]!.content), /local/);
  assert.match(JSON.stringify(results[1]!.content), /selection or creation alone/);
  assert.match(JSON.stringify(results[2]!.content), /missing target/);
  assert.match(JSON.stringify(results[5]!.content), /Workspace blocked/);
});
