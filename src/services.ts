import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { ServiceRequest, ServiceWithState, Sprite } from "@fly/sprites";
import { guest } from "./guest.js";
import { collectEvents } from "./output.js";

interface GuestService {
  desired_state?: string;
  endpoint?: { protocol: string; port: number };
  exposure?: string;
  public_url?: string;
  internal_url?: string;
}

// The raw definition can contain credentials in both process.env and process.argv.
export function formatGuestService(name: string, service: GuestService): string {
  const endpoint = service.endpoint;
  return [name, service.desired_state && `desired: ${service.desired_state}`,
    endpoint && `${endpoint.protocol}:${endpoint.port}`, service.exposure,
    service.public_url, service.internal_url].filter(Boolean).join(" · ");
}

export async function listGuestServices(pi: ExtensionAPI): Promise<Record<string, GuestService>> {
  return JSON.parse(await guest(pi, "services", "list")).services;
}

export async function createGuestService(pi: ExtensionAPI, name: string, config: ServiceRequest): Promise<string> {
  const flags: string[] = [];
  if (config.dir) flags.push("--dir", config.dir);
  if (config.httpPort !== undefined) flags.push("--http-port", String(config.httpPort));
  for (const dependency of config.needs || []) flags.push("--needs", dependency);
  for (const [key, value] of Object.entries(config.env || {})) {
    if (key.includes(",") || value.includes(",")) {
      throw new Error("S2 sprite-env splits --env on commas. Guest service environment keys and values cannot contain commas.");
    }
    flags.push("--env", `${key}=${value}`);
  }
  await guest(pi, "services", "create", name, ...flags, "--", config.cmd, ...config.args || []);
  return `Created ${name}.`;
}

export async function reconcileGuestServices(pi: ExtensionAPI, services: Array<ServiceRequest & { name: string }>): Promise<string[]> {
  const names = new Set(Object.keys(await listGuestServices(pi)));
  const results: string[] = [];
  for (const service of services) {
    results.push(names.has(service.name) ? `${service.name}: already configured` : await createGuestService(pi, service.name, service));
    names.add(service.name);
  }
  return results;
}

export function formatService(service: ServiceWithState): string {
  const status = service.state?.status || "unknown";
  const port = service.httpPort ? ` · http:${service.httpPort}` : "";
  const restarts = service.state?.restartCount ? ` · restarts:${service.state.restartCount}` : "";
  return `${service.name} · ${status}${port}${restarts} · ${service.cmd} ${service.args.join(" ")}`.trim();
}

export async function ensureService(
  sprite: Sprite,
  name: string,
  config: ServiceRequest,
  duration = "5s",
): Promise<string[]> {
  const existing = await sprite.listServices();
  if (existing.some((service) => service.name === name)) return [`${name}: already configured`];
  return collectEvents(await sprite.createService(name, config, duration));
}

export async function reconcileServices(
  sprite: Sprite,
  services: Array<ServiceRequest & { name: string; duration?: string }>,
): Promise<string[]> {
  const results: string[] = [];
  for (const service of services) {
    const { name, duration, ...config } = service;
    results.push(...await ensureService(sprite, name, config, duration));
  }
  return results;
}
