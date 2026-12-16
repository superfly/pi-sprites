---
description: Create or resume a complete Sprite development environment for this project
---

Development request: $ARGUMENTS

Follow the sprites skill. Outside S2, use `sprite_manage` for the requested target:

- New Sprite: use `action: "create"` with the requested name. Creation also selects it.
- Existing Sprite: use `action: "select"` with its name unless already selected. A failed lookup is not permission to create a replacement.

Wait for success before running `sprite_bootstrap` with the trusted project manifest. For a configured project without an explicit target, bootstrap can provision the environment directly. Bootstrap does not change routing, so select the returned Sprite before verification. If the tool is inactive, the user can run `/sprite-bootstrap [name]` and `/sprite-use <name>`.

Inside S2, use `/.sprite/bin/sprite-env` locally and `/.sprite/bin/sprite-env discover` plus grants for other Sprites.

Verify checkout, dependencies, declared policies and services on the target. Run browser checks only through `bash` there, never local Chrome or Puppeteer. Report the Sprite, workspace path, checkpoint, services, and verified access options.
