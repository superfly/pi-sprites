---
name: sprite-rpc-host
description: Installs and operates a durable Pi RPC service in a Sprite. Use for sessions that survive local disconnects or require HTTP and server-sent events.
---

# Pi RPC Host on Sprites

Outside S2, select a named target with `sprite_manage` first and wait for success. Use `sprite_rpc_host` with `action: "status"` before `install`, which replaces an existing service. Installation and proxying require a selected SDK target and API credentials, even inside S2. For token-free local inspection use `/.sprite/bin/sprite-env services get pi-rpc-host`. For another Sprite from S2, run `/.sprite/bin/sprite-env discover` first and respect grants.

Use `action: "proxy"` for local-only access. The user can run `/sprite-rpc install` and `/sprite-rpc proxy` in Pi. The proxy listens on the Pi host, not in the remote shell. Check health on the service port inside the Sprite and distinguish that from testing the proxy. The endpoints are:

- `GET /health` — service health.
- `POST /rpc` — one Pi RPC JSON command; returns its correlated response.
- `GET /events` — server-sent Pi events.

The service is not exposed through the Sprite URL by default. If `rpcHost.httpPort` is configured, `PI_SPRITES_RPC_SECRET` (or the configured secret environment variable) must be set first. Do not make an unauthenticated RPC host public.

Session files persist after service removal or a warm stop. The service does not keep S2 awake. After a warm stop it starts a fresh process on wake, so reconnect and check session state before resuming work.
