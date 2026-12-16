import type { ExtensionAPI, ExtensionContext, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { splitArgs } from "../src/args.js";
import { registerRuntimeLifecycle } from "../src/extension.js";
import { guest } from "../src/guest.js";
import { collectEvents, errorMessage, textResult } from "../src/output.js";
import { runtime } from "../src/runtime.js";

function checkpointTargetAvailable(): boolean {
  return runtime.remoteEnabled() || runtime.localGuest();
}

async function createCheckpoint(pi: ExtensionAPI, comment: string): Promise<string> {
  const target = runtime.selectedName;
  let id: string;
  if (target) {
    const sprite = runtime.sprite();
    const before = new Set((await sprite.listCheckpoints()).map((item) => item.id));
    await collectEvents(await sprite.createCheckpoint(comment));
    const created = (await sprite.listCheckpoints())
      .filter((item) => !before.has(item.id))
      .sort((a, b) => b.createTime.getTime() - a.createTime.getTime())[0];
    if (!created) throw new Error("Checkpoint completed but its id was not returned by the API.");
    id = created.id;
  } else if (runtime.localGuest()) {
    const result = JSON.parse(await guest(pi, "checkpoint", "create", "--comment", comment));
    id = result.drives?.[0]?.local_id;
    if (typeof id !== "string" || !id) throw new Error("sprite-env returned no local checkpoint ID.");
  } else throw runtime.selectionError();
  if (target !== runtime.selectedName) throw new Error("Sprite changed while checkpointing.");
  runtime.lastCheckpoint = id;
  return id;
}

async function listCheckpoints(pi: ExtensionAPI): Promise<string> {
  if (runtime.selectedName) {
    const checkpoints = await runtime.sprite().listCheckpoints();
    return checkpoints.length
      ? checkpoints
        .sort((a, b) => b.createTime.getTime() - a.createTime.getTime())
        .map((item) => `${item.id} · ${item.createTime.toISOString()}${item.isAuto ? " · automatic" : ""}${item.comment ? ` · ${item.comment}` : ""}`)
        .join("\n")
      : "No checkpoints found.";
  }
  if (runtime.localGuest()) {
    return guest(pi, "checkpoint", "list");
  }
  throw runtime.selectionError();
}

async function guestCheckpointId(pi: ExtensionAPI, id: string): Promise<string> {
  if (!id.startsWith("cp:")) return id;
  // Resolve against this guest rather than stripping the volume from an unrelated ID.
  const { checkpoints } = JSON.parse(await listCheckpoints(pi));
  const checkpoint = checkpoints.find((item: { id: string }) => item.id === id);
  if (!checkpoint?.local_id) throw new Error(`Checkpoint ${id} not found on this Sprite.`);
  return checkpoint.local_id;
}

async function restoreCheckpoint(pi: ExtensionAPI, id: string): Promise<void> {
  if (!id) throw new Error("A checkpoint id is required.");
  if (runtime.selectedName) {
    await collectEvents(await runtime.sprite().restoreCheckpoint(id));
    return;
  }
  if (runtime.localGuest()) {
    await guest(pi, "checkpoint", "restore", await guestCheckpointId(pi, id));
    return;
  }
  throw runtime.selectionError();
}

function mutatesState(event: ToolCallEvent): boolean {
  if (event.toolName === "write" || event.toolName === "edit") return true;
  if (event.toolName !== "bash") {
    return ["sprite_service", "sprite_policy", "sprite_rpc_host"].includes(event.toolName);
  }
  const command = "command" in event.input ? String(event.input.command) : "";
  return /(?:\brm\b|\bmv\b|\bcp\b|\bsed\s+-i\b|\binstall\b|\bupdate\b|\bupgrade\b|\bmigrate\b|\bdeploy\b|\bgit\s+(?:reset|clean|checkout|rebase)\b|\b(?:npm|pnpm|yarn|pip|apt|apk|brew)\s+(?:install|update|upgrade)\b)/i.test(command);
}

export default function checkpointExtension(pi: ExtensionAPI): void {
  registerRuntimeLifecycle(pi);
  let checkpointedTarget: string | undefined;
  let pending: Promise<string> | undefined;
  let turnIndex = 0;

  pi.registerCommand("sprite-checkpoint", {
    description: "Create a named filesystem checkpoint",
    handler: async (input, ctx) => {
      try {
        runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted());
        const comment = input.trim() || `Pi session checkpoint ${new Date().toISOString()}`;
        const id = await createCheckpoint(pi, comment);
        ctx.ui.notify(`Created checkpoint ${id}: ${comment}`, "info");
      } catch (error) { ctx.ui.notify(errorMessage(error), "error"); }
    },
  });

  pi.registerCommand("sprite-checkpoints", {
    description: "List filesystem checkpoints",
    handler: async (_input, ctx) => {
      try { runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted()); ctx.ui.notify(await listCheckpoints(pi), "info"); }
      catch (error) { ctx.ui.notify(errorMessage(error), "error"); }
    },
  });

  pi.registerCommand("sprite-restore", {
    description: "Restore a checkpoint after confirmation",
    handler: async (input, ctx) => {
      try {
        runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted());
        const id = splitArgs(input)[0] || "";
        if (!id) throw new Error("Usage: /sprite-restore <checkpoint-id>");
        const confirmed = await ctx.ui.confirm("Restore checkpoint?", `This replaces the current filesystem with ${id} and restarts the environment.`);
        if (!confirmed) return;
        await restoreCheckpoint(pi, id);
        ctx.ui.notify(`Restore of ${id} started. Active processes and sessions may be terminated.`, "warning");
      } catch (error) { ctx.ui.notify(errorMessage(error), "error"); }
    },
  });

  pi.registerCommand("sprite-undo", {
    description: "Restore the last checkpoint created by Pi",
    handler: async (_input, ctx) => {
      try {
        runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted());
        if (!runtime.lastCheckpoint) throw new Error("Pi has not created a checkpoint in this session.");
        const confirmed = await ctx.ui.confirm("Undo to last checkpoint?", `Restore ${runtime.lastCheckpoint}? Current filesystem changes will be replaced.`);
        if (!confirmed) return;
        await restoreCheckpoint(pi, runtime.lastCheckpoint);
        ctx.ui.notify(`Restore of ${runtime.lastCheckpoint} started.`, "warning");
      } catch (error) { ctx.ui.notify(errorMessage(error), "error"); }
    },
  });

  pi.registerTool({
    name: "sprite_checkpoint",
    label: "Sprite checkpoint",
    description: "Create, list, or inspect Sprite checkpoints. Restore is intentionally available only through a user command.",
    promptSnippet: "Create and inspect Sprite filesystem checkpoints",
    parameters: Type.Object({
      action: Type.Union([Type.Literal("create"), Type.Literal("list"), Type.Literal("get")]),
      comment: Type.Optional(Type.String()),
      id: Type.Optional(Type.String()),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted());
      if (params.action === "create") {
        const id = await createCheckpoint(pi, params.comment || "Pi checkpoint");
        return textResult(`Created checkpoint ${id}`, { id });
      }
      if (params.action === "list") return textResult(await listCheckpoints(pi));
      if (!params.id) throw new Error("id is required for get");
      if (runtime.localGuest()) {
        return textResult(await guest(pi, "checkpoint", "get", await guestCheckpointId(pi, params.id)));
      }
      return textResult(JSON.stringify(await runtime.sprite().getCheckpoint(params.id), null, 2));
    },
  });

  pi.on("turn_start", (event) => {
    turnIndex = event.turnIndex;
    checkpointedTarget = undefined;
    pending = undefined;
  });

  pi.on("tool_call", async (event, ctx) => {
    runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted());
    const mode = runtime.config.checkpoint?.mode || "risky";
    const target = runtime.status();
    if (mode === "off" || checkpointedTarget === target || !checkpointTargetAvailable()) return;
    if (mode === "risky" && !mutatesState(event)) return;
    pending ??= createCheckpoint(pi, `Pi turn ${turnIndex}: before ${event.toolName}`);
    try {
      await pending;
      checkpointedTarget = target;
    } catch (error) {
      return { block: true, reason: `Could not create safety checkpoint: ${errorMessage(error)}` };
    } finally {
      pending = undefined;
    }
  });
}
