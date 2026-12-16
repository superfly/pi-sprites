import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ServiceRequest } from "@fly/sprites";
import { Type } from "typebox";
import { splitArgs } from "../src/args.js";
import { registerRuntimeLifecycle } from "../src/extension.js";
import { guest } from "../src/guest.js";
import { collectEvents, errorMessage, textResult } from "../src/output.js";
import { runtime } from "../src/runtime.js";
import { createGuestService, formatGuestService, formatService, listGuestServices, reconcileGuestServices, reconcileServices } from "../src/services.js";

async function listServices(pi: ExtensionAPI): Promise<string> {
  const services = runtime.localGuest()
    ? Object.entries(await listGuestServices(pi)).map(([name, service]) => formatGuestService(name, service))
    : (await runtime.sprite().listServices()).map(formatService);
  return services.join("\n") || "No services configured.";
}

async function serviceAction(pi: ExtensionAPI, action: string, args: string[], ctx: ExtensionContext,
  options: Omit<ServiceRequest, "cmd" | "args"> = {}): Promise<string> {
  const local = runtime.localGuest();
  const name = args[0];
  switch (action) {
    case "list": return listServices(pi);
    case "get":
      if (!name) throw new Error("Usage: /sprite-service get <name>");
      if (local) return formatGuestService(name, JSON.parse(await guest(pi, "services", "get", name)).service);
      return formatService(await runtime.sprite().getService(name));
    case "create": {
      if (!name || !args[1]) throw new Error("Usage: /sprite-service create <name> <command> [args...]");
      const config = {
        ...options,
        cmd: args[1],
        args: args.slice(2),
        dir: options.dir || (local ? ctx.cwd : runtime.remoteCwd),
      };
      if (local) return createGuestService(pi, name, config);
      const lines = await collectEvents(await runtime.sprite().createService(name, config, "5s"));
      return lines.join("\n") || `Created ${name}.`;
    }
    case "start":
    case "stop":
    case "restart": {
      if (!name) throw new Error(`Usage: /sprite-service ${action} <name>`);
      if (local) {
        await guest(pi, "services", action, name);
        return `${action} requested for ${name}.`;
      }
      const sprite = runtime.sprite();
      const stream = action === "start"
        ? await sprite.startService(name, "5s")
        : action === "stop"
          ? await sprite.stopService(name)
          : await sprite.restartService(name, "5s");
      const lines = await collectEvents(stream);
      return lines.join("\n") || `${action} requested for ${name}.`;
    }
    case "logs": {
      if (!name) throw new Error("Usage: /sprite-service logs <name> [lines]");
      const count = Number(args[1]) || 100;
      if (local) return guest(pi, "services", "logs", name, "--lines", String(count));
      const lines = await collectEvents(await runtime.sprite().getServiceLogs(name, { lines: count }));
      return lines.join("\n") || `No logs for ${name}.`;
    }
    case "delete": {
      if (!name) throw new Error("Usage: /sprite-service delete <name>");
      const confirmed = await ctx.ui.confirm("Delete service?", `Delete the ${name} service definition? Logs remain on disk.`);
      if (!confirmed) return "Cancelled.";
      if (local) await guest(pi, "services", "delete", name);
      else await runtime.sprite().deleteService(name);
      return `Deleted ${name}.`;
    }
    case "reconcile": {
      const configured = runtime.config.bootstrap?.services || [];
      if (!configured.length) return "No services are declared in .pi/sprites.json.";
      const lines = local ? await reconcileGuestServices(pi, configured) : await reconcileServices(runtime.sprite(), configured);
      return lines.join("\n") || "Services reconciled.";
    }
    default: throw new Error("Usage: /sprite-service [list|get|create|start|stop|restart|logs|delete|reconcile] ...");
  }
}

export default function servicesExtension(pi: ExtensionAPI): void {
  registerRuntimeLifecycle(pi);
  pi.registerCommand("sprite-services", {
    description: "List services in the selected Sprite",
    handler: async (_input, ctx) => {
      try { runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted()); ctx.ui.notify(await listServices(pi), "info"); }
      catch (error) { ctx.ui.notify(errorMessage(error), "error"); }
    },
  });

  pi.registerCommand("sprite-service", {
    description: "Create, inspect, operate, or reconcile a Sprite service",
    handler: async (input, ctx) => {
      try {
        runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted());
        const [action = "list", ...args] = splitArgs(input);
        ctx.ui.notify(await serviceAction(pi, action, args, ctx), "info");
      } catch (error) { ctx.ui.notify(errorMessage(error), "error"); }
    },
  });

  pi.registerTool({
    name: "sprite_service",
    label: "Sprite service",
    description: "List, inspect, create, start, stop, restart, or read logs for services in the selected Sprite.",
    promptSnippet: "Manage persistent services in a Sprite",
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("list"), Type.Literal("get"), Type.Literal("create"), Type.Literal("start"),
        Type.Literal("stop"), Type.Literal("restart"), Type.Literal("logs"), Type.Literal("reconcile"),
      ]),
      name: Type.Optional(Type.String()),
      command: Type.Optional(Type.String()),
      args: Type.Optional(Type.Array(Type.String())),
      dir: Type.Optional(Type.String()),
      env: Type.Optional(Type.Record(Type.String(), Type.String())),
      needs: Type.Optional(Type.Array(Type.String())),
      httpPort: Type.Optional(Type.Number()),
      lines: Type.Optional(Type.Number()),
    }),
    async execute(_id, params, _signal, _onUpdate, ctx) {
      runtime.ensureConfigured(ctx.cwd, ctx.isProjectTrusted());
      const { action, name, command, args, lines, ...options } = params;
      if (action === "list" || action === "reconcile") return textResult(await serviceAction(pi, action, [], ctx));
      if (!name) throw new Error("name is required");
      const argv = [name];
      if (action === "create") {
        if (!command) throw new Error("command is required for create");
        argv.push(command, ...args || []);
      } else if (action === "logs") argv.push(String(lines || 100));
      return textResult(await serviceAction(pi, action, argv, ctx, options));
    },
  });
}
