---
description: Install a durable Pi RPC service in the selected Sprite
---

RPC request: $ARGUMENTS

Follow the sprites and sprite-rpc-host skills. Outside S2, first select the named Sprite with `sprite_manage` and wait for success. Inside S2, inspect the local service with `/.sprite/bin/sprite-env services get pi-rpc-host`; for peers use `/.sprite/bin/sprite-env discover` and grants. Installation still needs a selected SDK target and credentials.

Verify or install the private service with `sprite_rpc_host`, create a local proxy, and check `/health`. Distinguish remote service health from host proxy reachability. Provide concise `POST /rpc` and `GET /events` examples without revealing secrets. Require bearer authentication for URL exposure and leave public access decisions to the organization.
