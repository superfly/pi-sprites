import { existsSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export async function guest(pi: ExtensionAPI, ...args: string[]): Promise<string> {
  const cli = existsSync("/.sprite/bin/sprite-env") ? "/.sprite/bin/sprite-env" : "sprite-env";
  const result = await pi.exec(cli, args);
  if (result.code !== 0) throw new Error(result.stderr || result.stdout || `sprite-env ${args[0]} failed`);
  return result.stdout.trim();
}
