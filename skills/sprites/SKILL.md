---
name: sprites
description: Routes Pi work to the requested Sprite. Use when a user names a Sprite for a task, including browser automation, remote development, services, checkpoints, policies, proxies, or lifecycle work.
---

# Sprites

## Pi outside a Sprite

For an existing Sprite, first call `sprite_manage` with `{"action":"select","name":"<name>"}` unless already routed there. For a requested new Sprite, use `action: "create"` instead. Wait for success before any file, shell, or browser work. Do not batch selection with other tools. If selection fails, report the blocker and ask the user to run `/sprite-use <name>` to retry. Only the user can return to local mode with `/sprite-local`.

In `auto` mode, `sprite_manage` is available before selection; the other `sprite_*` tools activate with a remote selection or inside a Sprite. Use `action: "status"` if the target is unclear or `list` to find an unnamed target. Slash commands are for the user, not shell commands. If the tool is unavailable, ask the user to run `/sprite-use <name>` for an existing Sprite or `/sprite-new <name>` for a new one.

After selection, Pi's `read`, `write`, `edit`, `bash`, `grep`, `find`, `ls`, and `!` run remotely except for reads of registered Pi skill files. Run browser setup, navigation, and screenshots through remote `bash` on that Sprite. Check available browser tooling there. Never fall back to local Chrome, local Puppeteer, or a host browser extension. If the remote browser cannot run, report what is missing.

Use `sprite_bootstrap` only for a trusted project's `.pi/sprites.json`; it executes project commands and does not switch routing. For local-only TCP access, have the user run `/sprite-proxy <remote-port>`.

## Pi inside S2

Read `/.fly/AGENTS.md`. Normal tools already run here. Pi's shell may omit `/.sprite/bin` from PATH. Use `/.sprite/bin/sprite-env` for every `sprite-env` command below, falling back to `sprite-env` on PATH only if the absolute path is absent. Use `/.sprite/bin/sprite-env info` to identify this Sprite. Guest services, checkpoints, and policy inspection need no organization token. Tool visibility does not supply SDK credentials.

For another Sprite, first run `/.sprite/bin/sprite-env discover`. Use only discovered destinations and granted services via their internal addresses. Run commands there with `/.sprite/bin/sprite-env sprite exec <name> -- /bin/sh -lc '…'` only with a `sprite.exec` grant for that target. If a grant is missing, report it; do not substitute this Sprite's browser or workspace.

Inspect `/.sprite/bin/sprite-env policy network get` and `/.sprite/bin/sprite-env policy privileges get`. Respect restrictions; never bypass them with IP addresses. For third-party APIs or denied hosts, run `/.sprite/bin/sprite-env connectors find <service-or-host>` before requesting credentials or policy changes. Leave `/.fly` and `/.sprite` to the runtime.

## Services and recovery

Use `sprite_service` remotely or `/.sprite/bin/sprite-env services` in the guest for long-running servers and workers, not background jobs. Manage package daemons with `sudo systemctl` instead when `ps -p 1 -o comm=` reports `systemd`. Services restart on wake but do not keep the Sprite awake. Use automations for scheduled work.

Give services descriptive names without `--` or a `sprite` prefix. Check `/.sprite/bin/sprite-env services get <name>` for readiness, `public_url`, `exposure`, `internal_url`, and grants. A public URL can require authentication; only the organization can enable public access from outside. TCP services are internal. Never expose secrets, arbitrary files, or unauthenticated admin endpoints. On failure check service logs and refresh discovery for cross-Sprite calls.

Use `sprite_checkpoint` remotely or `/.sprite/bin/sprite-env checkpoint create --comment '…'` locally before risky changes and when a milestone works. Preserve diagnostics on failure. Restore discards later filesystem changes and does not restore running processes. Ask for confirmation first; in Pi the user runs `/sprite-restore <id>` or `/sprite-undo`.

Retain Sprites unless cleanup is configured or explicitly requested. Manual destruction is permanent and requires the user to confirm `/sprite-destroy <name>`.
