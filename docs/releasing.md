# npm releases

`pi-sprites` is published to npm as [`@flydotio/pi-sprites`](https://www.npmjs.com/package/@flydotio/pi-sprites). The `pi-package` keyword in `package.json` is what lists it in the [pi.dev package catalog](https://pi.dev/packages).

```bash
pi install npm:@flydotio/pi-sprites
```

Releases are published by `.github/workflows/publish.yml` when a GitHub release is published. The workflow authenticates with npm trusted publishing (OIDC), so there is no npm token in this repository.

## First release

The `@flydotio` npm scope is owned by the Fly.io npm organization. Trusted publishing can only be configured on a package that already exists, so the first version is published by hand:

1. From a clean, reviewed `main` checkout, run `npm ci`, `npm run check`, and `npm run pack:check`.
2. As a member of the `flydotio` npm organization, run `npm publish --access public`.
3. In the npm package settings for `@flydotio/pi-sprites`, configure a GitHub Actions trusted publisher with:
   - organization: `superfly`
   - repository: `pi-sprites`
   - workflow filename: `publish.yml`
4. Under the package's publishing access settings, require two-factor authentication and disallow tokens, so only the trusted publisher can release.

Do not add an `NPM_TOKEN` secret to this repository. Trusted publishing attaches npm provenance automatically because the repository and package are public.

## Cutting later releases

1. Update `version` in `package.json` and `package-lock.json`.
2. Move the relevant entries from `Unreleased` in `CHANGELOG.md` into a versioned section with the release date.
3. Open and merge a pull request after CI passes.
4. Publish a GitHub release whose tag is exactly `v<package-version>`. The publish workflow rejects any other tag, runs the checks, and publishes to npm.

The gated live Sprites test already runs on trusted `main` pushes, so the publish workflow does not need a Sprites credential.
