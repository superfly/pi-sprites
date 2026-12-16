---
name: sprite-api-gateway
description: Uses Sprite Connectors for third-party APIs without exposing credentials. Use for external services, denied hosts, or HTTP 401 and 403 responses inside a Sprite.
---

# Sprite API Gateway

Run connector commands inside the target Sprite. Outside S2, first select a named target with `sprite_manage` (`action: "select"`, `name`) and wait for success before using remote `bash`. From another S2 guest, run `/.sprite/bin/sprite-env discover` first and use only granted access. Connector permissions belong to the calling Sprite.

## Discover connectors

When a task names a third-party service, a host is denied, or a request returns 401 or 403, run this before asking for credentials:

```bash
/.sprite/bin/sprite-env connectors find <service-or-host>
```

Follow `match` and `next_step`:

- `connected`: For a private network, use the private hostname in `usage_snippet`. For HTTP, use `gateway_base_url` and the provider path from that snippet.
- `restricted`: Give the user `manage_url` and `access_reason` and wait for access.
- `available`: Relay the setup link or dashboard instructions and repeat discovery after setup. The credential stays off the Sprite.
- `none`: Follow `next_step`; for a suggested Custom API connector provide the base URL and auth header name, not a key.

## Calling a connector

For HTTP path examples, query the guest bridge, not the organization API:

```bash
curl -sS 'http://sprite.internal/v1/gateway/list?provider=<provider>'
```

Do not add the provider's authorization header. The gateway authenticates the calling Sprite and attaches the stored credential after evaluating connector access policy.

Never ask the user to paste a provider key into the Sprite or put one in a file or service environment when a connector can hold it. Respect policy denials.
