---
description: Run branch CI in an isolated Sprite and report evidence and recovery steps
---

CI request: $ARGUMENTS

Follow the sprites and sprite-ci skills. Run `sprite_ci` with the requested command or the project default. If inactive, have the user run `/sprite-ci [command]`. CI refreshes the pushed branch unless `bootstrap.branch` overrides it; do not claim it tested unpushed changes.

Report the Sprite, checked branch or revision when known, command, result, failure evidence, checkpoint and cleanup status, and next diagnostic action. Retain failures unless cleanup is configured or explicitly requested.
