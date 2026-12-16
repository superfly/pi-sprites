---
description: Run a risky experiment behind a recoverable Sprite checkpoint
---

Experiment: $ARGUMENTS

Follow the sprites skill. Outside S2, select the named Sprite first with `sprite_manage` and wait for success. Inside S2, use `/.sprite/bin/sprite-env` locally and `/.sprite/bin/sprite-env discover` plus grants for another Sprite. Confirm a labeled filesystem checkpoint on the target before running the experiment. Record its ID and scope.

Verify the result on that Sprite. Run browser work through target `bash`, never local Chrome or Puppeteer. On failure, preserve diagnostics and explain that restore discards later changes. Require confirmation before restore; the user runs `/sprite-restore <id>` in Pi.
