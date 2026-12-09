# Connect an AI coding assistant

Clone this public repository, run `npm install` and `npm run build`, and keep the clone as your SDK development workspace. It contains `shared/interfaces.js`, `games/` and the browser preview files. You do not need the private Hanpann platform repository.

Use the built `dist/index.js` entrypoint and set `HANPANN_ROOT` explicitly. This separates the client's current directory from the directory in which games are created.

## Claude Code and Cursor

Use the direct-entrypoint JSON from the root README in the workspace's `.mcp.json`. For Cursor use `.cursor/mcp.json` and omit `type`.

For the clone, set the absolute Node path, `args` to the clone's `dist/index.js`, and `HANPANN_ROOT` to that clone. On Windows, `C:/Program Files/nodejs/node.exe` is a typical Node path; use your actual path. Paths with spaces are supported without extra shell quotes inside JSON values.

The JSON templates in `sdk/mcp-examples/` demonstrate a separately installed npm runtime and are also used by the tarball smoke test. For that form, replace `__NODE_EXECUTABLE__` with the absolute Node path, `__MCP_INSTALL_ROOT__` with the separate runtime installation directory, and `__HANPANN_ROOT__` with the SDK workspace clone. Their `node_modules/hanpann-mcp/dist/index.js` path is intentional.

Follow the host's project trust and MCP approval steps, reconnect the server, and ask:

```text
Call hanpann_catalog with include_games=false.
Report the SDK version and available templates.
```

Expect SDK `1.0.0`, MCP `0.2.2` and `native-basic`.

Then ask the assistant to call `hanpann_create_game` with a unique `game_id`, Korean/English names and a category; validate it; preview it; run `hanpann_test`; and call `hanpann_package` only after tests pass. Existing games are not overwritten.

`hanpann_preview` defaults to route preparation. Pass `start_server=true` to run a preview server and keep the MCP connection open. This requires the clone's Vite development dependency. Preview mode does not use production records or leaderboard submission.

## Codex

In your Codex MCP configuration, use a local stdio command equivalent to:

```toml
[mcp_servers.hanpann-creator]
command = "/absolute/path/to/node"
args = ["/absolute/path/to/hanpann-mcp/dist/index.js"]

[mcp_servers.hanpann-creator.env]
HANPANN_ROOT = "/absolute/path/to/hanpann-mcp"
```

Merge with your existing configuration rather than replacing it. Do not use Codex plugin-only variables in Claude Code or Cursor.

## Published npm package

`hanpann-mcp@0.2.1` is published on npm; `0.2.2` is the release target. Once `hanpann-mcp@0.2.2` is visible on npm, you can run the server with `npx -y hanpann-mcp@0.2.2` and the same `HANPANN_ROOT`. Windows hosts may require `cmd /c npx` for `.cmd` launchers. The absolute Node entrypoint above avoids that launcher difference.

Do not start `npx` with this clone as the working directory. Its own package name is `hanpann-mcp`, so `npx` resolves the unbuilt local package instead of the registry version and the server exits at once (the host reports `CONNECTION_CLOSED`). Hosts usually start servers in the project folder, so on Windows use:

```powershell
claude mcp add --scope local --env "HANPANN_ROOT=D:/path/to/hanpann-mcp" --transport stdio hanpann-creator -- cmd /c "cd /d %TEMP% && npx -y hanpann-mcp@0.2.2"
```

For Cursor, the equivalent `args` are `["/c", "cd /d %TEMP% && npx -y hanpann-mcp@0.2.2"]`.

On macOS and Linux, start it from `/tmp` the same way: `sh -c 'cd /tmp && exec npx -y hanpann-mcp@0.2.2'` (Cursor `command` `sh`, `args` `["-c", "cd /tmp && exec npx -y hanpann-mcp@0.2.2"]`).

The tarball does not create a full SDK workspace. Keep using this public clone for the SDK interfaces and browser preview; npm publication does not make a local stdio process available to remote/mobile clients.

## Checks and removal

`npm run mcp:package-smoke` installs a local source tarball separately and runs three configurations. Add `-- --published` to download and verify the exact npm release instead; release 0.2.0 passed on Windows and Linux. A successful result proves the protocol and example commands, not a host app's approval UI or browser rendering.

To remove a connection, remove only `hanpann-creator` from the host configuration and reconnect. To update, fetch a reviewed release, reinstall dependencies, rebuild and reconnect. Check the runtime version with `hanpann_catalog`.
