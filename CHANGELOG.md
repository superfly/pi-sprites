# Changelog

Notable user-visible changes to `pi-sprites` are recorded here. The project follows [Semantic Versioning](https://semver.org/) after publication, with the usual allowance for breaking changes during the initial `0.x` series.

## Unreleased

### Added

- Publish to npm as `@flydotio/pi-sprites` through a GitHub Actions trusted-publishing workflow, so the package can be installed with `pi install npm:@flydotio/pi-sprites` and is listed in the pi.dev package catalog.
- Core Sprite selection and native Pi tool routing.
- Checkpoints, services, policies, reproducible bootstrap, retained CI, worker pools, and a durable Pi RPC host.
- Package skills, prompt templates, extension guides, unit coverage, and gated live end-to-end tests.
- S2 guest checkpoint, service, and policy commands work without a Sprites API token.

### Changed

- Bootstrap checks workspace permissions and tries to remove the newly created empty workspace if `sudo chown` fails.
- Pi blocks known host browser tools during requests that mention a Sprite and while a remote Sprite is selected.
- Pi can select a named Sprite before starting work. A failed selection blocks workspace tools until the user selects or creates a Sprite or runs `/sprite-local`.
- Retained CI refreshes the pushed branch and rejects tracked edits from setup. Generated CI and worker names now include a project-specific hash. Existing Sprites keep their old names.
- Use `/sprite-ci-report` and `/sprite-worker-plan` for prompt templates. `/sprite-ci` and `/sprite-workers` remain extension commands.

### Security

- Project configuration and setup commands require Pi project trust.
- CI and worker orchestration use explicit Sprite handles instead of mutating user selection.
- Remote shell execution does not copy the local Pi process environment into a Sprite.
