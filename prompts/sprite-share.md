---
description: Turn a development process into a durable service and explain safe access
---

Service request: $ARGUMENTS

Follow the sprites skill. Outside S2, first select a named target with `sprite_manage` and wait for success before inspecting the application. Use `sprite_service` remotely or token-free `/.sprite/bin/sprite-env services` locally inside S2. For another Sprite from S2, use `/.sprite/bin/sprite-env discover` and grants first.

Create or reconcile the service and verify readiness and health after restart. Report actual exposure and granted internal access, not just the URL. For local access explain how the user can run `/sprite-proxy <remote-port>`. Keep authentication in place; public access requires an external organization decision. Never expose secrets, arbitrary files, or unprotected admin endpoints.
