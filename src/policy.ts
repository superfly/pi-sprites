import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Sprite } from "@fly/sprites";
import { guest } from "./guest.js";
import type { PolicyConfig } from "./types.js";

export type PolicyClient = Pick<Sprite, "getNetworkPolicy" | "updateNetworkPolicy" | "getPrivilegesPolicy" | "updatePrivilegesPolicy">
  & Partial<Pick<Sprite, "getResourcesPolicy" | "updateResourcesPolicy">>;

export function guestPolicies(pi: ExtensionAPI): PolicyClient {
  return {
    getNetworkPolicy: async () => JSON.parse(await guest(pi, "policy", "network", "get")),
    getPrivilegesPolicy: async () => JSON.parse(await guest(pi, "policy", "privileges", "get")),
    async updateNetworkPolicy(policy) {
      await guest(pi, "policy", "network", "set", JSON.stringify(policy));
    },
    async updatePrivilegesPolicy(policy) {
      await guest(pi, "policy", "privileges", "set", JSON.stringify(policy));
    },
  };
}

export async function applyPolicies(sprite: PolicyClient, policy: PolicyConfig | undefined): Promise<string[]> {
  if (!policy) return [];
  if (policy.resources && !sprite.updateResourcesPolicy) {
    throw new Error("Resource policies are not supported inside S2. No policies were applied.");
  }
  const applied: string[] = [];
  if (policy.network) {
    await sprite.updateNetworkPolicy(policy.network);
    applied.push("network");
  }
  if (policy.privileges) {
    await sprite.updatePrivilegesPolicy(policy.privileges);
    applied.push("privileges");
  }
  if (policy.resources && sprite.updateResourcesPolicy) {
    await sprite.updateResourcesPolicy(policy.resources);
    applied.push("resources");
  }
  return applied;
}
