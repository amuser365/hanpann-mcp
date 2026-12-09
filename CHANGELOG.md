# Changelog

## 0.2.2 — release candidate

Patch release from the first browser check of the preview and host shutdown.

### Fixed

- The MCP server now exits when the host closes stdin, which also stops any preview server it started. Before, a running preview kept the server alive after the host disconnected, so the Vite preview stayed up on its port.
- The starter template sizes its padding and text with container query units (`cqi`, with a `vw` fallback), and the preview frame is a size container. In the 390px mobile frame of a wide window the title no longer grows to 64px and gets cut off.
- The preview page uses an inline icon instead of `/favicon.svg`, which does not exist in an SDK workspace and logged a 404.

### Documentation

- The release docs name 0.2.1 as published and 0.2.2 as the release target, and show the macOS/Linux launcher `sh -c 'cd /tmp && exec npx -y hanpann-mcp@0.2.2'`.

## 0.2.1 — 2026-12-09

Patch release from the first real Claude Code host verification of 0.2.0 on Windows.

### Fixed

- `hanpann_package` no longer fails with `EPERM: operation not permitted, rename` on Windows while a preview server is running. A directory cannot be renamed there while a file watcher or antivirus scanner holds a handle inside it. The final move now retries briefly and then falls back to copy-and-delete; a failed copy removes the partial destination. Package contents, checksums and package hashes are unchanged.
- The development workspace's preview server no longer watches the generated `output/`, `dist/` and top-level `templates/` directories (new `vite.config.js`), which removes the lock in a cloned workspace. `sdk/templates` and games stay watched.

### Added

- `hanpann_package` results report `moveMethod`: `rename`, `copy` (locked build directory, with `moveFallback.renameError` and whether the temporary directory was removed) or `reused` (an identical package already existed).
- Regression tests for the copy fallback and for `moveMethod` on first and repeated packaging.

### Release tooling

- The tarball smoke test now works under `npm publish --dry-run`. Its nested `npm pack`/`npm install` no longer inherit `npm_config_dry_run`, and it empties `output/npm-packages` first, so a stale tarball can no longer pass the checks.

### Documentation

- Windows `npx` note: inside this repository the package name matches the workspace, so `npx hanpann-mcp` resolves the unbuilt local package and the stdio server exits immediately (`CONNECTION_CLOSED`). Start it from another directory, for example `cmd /c "cd /d %TEMP% && npx -y hanpann-mcp@0.2.1"`, or use the built `dist/index.js` entrypoint.

## 0.2.0 — 2026-12-08

- Six local stdio MCP tools for the Hanpann SDK v1 creator workflow.
- Starter templates, structural validation, preview route/server support and fixed local tests.
- Content-addressed local game packages and SHA-256 payload verification.
- Public minimal SDK development workspace; private platform sources and game collection excluded.
- Claude Code/Cursor configuration examples and three-configuration tarball smoke test.
- Catalog includes new manifest games created after server startup.
- MIT license for the public tools and templates.

Hosted game submissions, public game pages, creator analytics, advertising integration and revenue sharing are not included in this release.
