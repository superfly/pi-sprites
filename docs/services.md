# Services

The services extension manages long-running processes through the Sprite service manager. Services are a better fit than foreground shell commands for dev servers, databases, agents, and daemons that should survive a disconnect or restart after failure.

## Commands

```text
/sprite-services
/sprite-service list
/sprite-service get <name>
/sprite-service create <name> <command> [args...]
/sprite-service start <name>
/sprite-service stop <name>
/sprite-service restart <name>
/sprite-service logs <name> [lines]
/sprite-service delete <name>
/sprite-service reconcile
```

Inside S2, when Pi is not routing remotely, these commands and `sprite_service` use `sprite-env services` on the current Sprite. No Sprite selection or API token is needed. `list` and `get` show the desired state and available addresses, not process arguments or environment variables. Use `logs` for output; guest creation does not stream logs or use `duration`.

The short `create` command uses Pi's working directory in the guest and `remoteCwd` on a selected remote Sprite. Use project configuration or the model tool when a service needs environment variables, dependencies, or an HTTP port. S2 splits `--env` on commas, so Pi rejects commas in guest service environment keys and values before invoking the CLI. This restriction does not apply to command arguments or remote SDK targets. Delete asks for confirmation and removes the service definition; logs remain on disk.

## Declaring services

Services live under `bootstrap.services` because bootstrap reconciles them as part of creating an environment:

```json
{
  "bootstrap": {
    "services": [
      {
        "name": "web",
        "cmd": "npm",
        "args": ["run", "dev"],
        "dir": "/workspace/my-project",
        "env": { "NODE_ENV": "development" },
        "needs": [],
        "httpPort": 3000,
        "duration": "10s"
      }
    ]
  }
}
```

`/sprite-service reconcile` creates missing configured services. Existing services with the same name are left unchanged; reconciliation does not update or delete them.

`httpPort` routes the service through the Sprite URL. It does not make that URL public: Sprites use authenticated `sprite` URL access by default, and changing the URL to `public` is a separate, explicit platform setting. Omit `httpPort` when the service should be reachable only inside the Sprite or through `/sprite-proxy`.

`duration` controls how long service output is monitored during creation; it is not a service lifetime. The service manager continues running the process after that monitoring window.

## Model tool

`sprite_service` can list, inspect, create, start, stop, restart, read logs, and reconcile services. Its create action accepts `command`, `args`, `dir`, `env`, `needs`, and `httpPort`. Service deletion remains a confirmed user command.

## Example

```text
/sprite-service create web npm run dev
/sprite-service logs web 200
/sprite-proxy 3000 3000
/sprite-service restart web
```

Outside guest mode this extension uses the SDK on the selected or configured Sprite and does not itself select one.
