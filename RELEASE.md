# Release checklist

This repository is prepared for the `hanpann-mcp@0.2.1` patch release. `0.2.0` is already published; do not republish or overwrite it. A prepared tarball is not evidence of an npm publication. Check the name, owner and version in the live registry before publishing.

## 1. Validate this public repository

Run in the public creator repository, not in the private Hanpann platform repository:

```powershell
npm.cmd install
npm.cmd run check:release
npm.cmd publish --dry-run
```

`check:release` runs the public tests, build, three-configuration tarball smoke and dependency audit. It is also a `prepublishOnly` hook. Do not use `--ignore-scripts` to skip the release hook when publishing. Inspect the `npm publish --dry-run` file list; only the server bundle, templates, schema, documentation and MIT license should be included.

Connect at least one real AI host to the public workspace and call the catalog and game creation tools. Confirm the local browser preview. The SDK-client smoke test does not verify an application's approval UI. Record host/platform checks honestly. If GitHub Actions is available, require its Windows and Linux checks to pass before npm publication.

## 2. Create the public repository and upload

The intended repository is `amuser365/hanpann-mcp`, separate from the private platform. If creating it through the GitHub website, make an empty public repository without an auto-generated README or license. Upload only this public creator tree. Do not point the private Hanpann repository's origin at the public repository or push its history.

If using GitHub CLI from a normal development terminal, verify authentication before creating it. Browser/CLI authentication, npm login and any 2FA/passkey prompts are completed by the owner. Never paste tokens into source files, commits, issue comments or chat.

This export may already be initialized as a local Git repository. Review `git status` and commit the public tree before pushing. Its `origin` should be `https://github.com/amuser365/hanpann-mcp.git`; it must not be the private platform repository.

## 3. Verify npm ownership and publish

```powershell
npm.cmd whoami
npm.cmd view hanpann-mcp name version maintainers dist-tags --json
```

A registry 404 means the unscoped name is not currently published; it does not reserve the name. If another owner has the name, choose a scope/name and update the package and documentation together before continuing. Do not overwrite or transfer someone else's package. If the version already exists, inspect it and use a new patch version for changes.

If login is required, run `npm.cmd login` and complete the official browser flow. Once ownership and all checks are confirmed:

```powershell
npm.cmd publish --access public
npm.cmd view hanpann-mcp@0.2.1 name version dist.integrity dist.tarball --json
npm.cmd view hanpann-mcp dist-tags --json
```

Complete any 2FA/passkey prompt yourself. Do not set `latest` or announce the release until publication and a fresh external install are verified. Install the exact published version in a clean runtime and repeat the SDK-client tool loop. Keep the public workspace for browser preview files.

## 4. Follow-up

- Record the actual GitHub commit, CI results, npm version/integrity and clean-install result.
- Change README wording from release target to released only after registry confirmation.
- Create a `v0.2.1` Git tag on the tested release commit after publication.
- Update the installation webpage and discovery listings afterward; do not deploy the private platform as part of this release.
- Submission, hosted pages, creator statistics and ad revenue sharing remain roadmap features until separately implemented.
