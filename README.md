# Hanpann Creator MCP

**Build a browser game. Help it find its players.**

[한국어](./README.ko.md) · [Hanpann](https://www.hanpann.com/) · [Client setup](./docs/CLIENT_SETUP.md) · [Roadmap](./ROADMAP.md)

Hanpann Creator gives AI coding assistants a local workflow for creating, validating, previewing, testing and packaging games for Hanpann. This public repository contains the creator tools and a minimal SDK development workspace. You can develop here without access to Hanpann's private platform repository.

Our direction is to help solo developers spend more time making games and give those games a place where people can discover and play them. We are working toward reviewed game publishing, shareable game pages and creator analytics, followed by platform advertising and potential creator revenue sharing.

**Available today:** local game development and checksummed packages. **Planned:** hosted submissions, review, publishing and creator analytics. Advertising integration and revenue sharing are future plans; no payout program or revenue split is offered by this release. Audience growth and revenue depend on the platform and individual games.

## Quick start

Node.js 22.12+ is required for this development workspace. Clone the public creator workspace, install its dependencies, then make a starter:

```bash
git clone https://github.com/amuser365/hanpann-mcp.git
cd hanpann-mcp
npm install
npm run build
npm run sdk:create -- my-first-game "My First Game"
npm run sdk:preview -- my-first-game
```

The starter is a small tap game. Ask your coding assistant to implement your own game rules, visuals and tests using the Engine/UI contract. Creator is a development toolkit; it does not supply finished games for every prompt or genre.

To validate and package your game:

```bash
npm run sdk:check -- my-first-game
npm run sdk:test -- my-first-game
npm run sdk:package -- my-first-game
```

Packages are written under `output/sdk-packages/`. These commands do not upload or publish your game.

## Connect your AI coding assistant

Add this server to Claude Code's project `.mcp.json`. For Cursor use `.cursor/mcp.json` and omit `type`. Use the absolute paths of your own Node executable and cloned workspace. Merge the server entry with existing configuration.

```json
{
  "mcpServers": {
    "hanpann-creator": {
      "type": "stdio",
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/hanpann-mcp/dist/index.js"],
      "env": { "HANPANN_ROOT": "/absolute/path/to/hanpann-mcp" }
    }
  }
}
```

On Windows, forward slashes work, including in paths with spaces. Follow the host's project trust and MCP approval prompts. Start by asking: "Call hanpann_catalog with include_games=false and tell me the SDK version and templates."

`hanpann-mcp@0.2.0` is [published on npm](https://www.npmjs.com/package/hanpann-mcp); the release target is `hanpann-mcp@0.2.1`. Once 0.2.1 is visible on npm, run the version-pinned stdio server with `npx -y hanpann-mcp@0.2.1` and `HANPANN_ROOT` pointing to your SDK workspace. On Windows, do not launch `npx` from inside this clone: its package name is also `hanpann-mcp`, so `npx` resolves the unbuilt local package and the server exits immediately. Use `cmd /c "cd /d %TEMP% && npx -y hanpann-mcp@0.2.1"` or the built entrypoint. The npm tarball contains the server and templates; cloning this public repository supplies the development workspace and browser preview files. Installing the npm package alone does not create a workspace.

## Tools

| Tool | Purpose |
|---|---|
| `hanpann_catalog` | Read SDK capabilities, categories, templates and games |
| `hanpann_create_game` | Create a starter without overwriting an existing game |
| `hanpann_validate` | Sync manifests and check one game's SDK structure |
| `hanpann_preview` | Prepare a preview route or start the local preview server |
| `hanpann_test` | Run validation and fixed local game tests |
| `hanpann_package` | Build a local package with SHA-256 checksums |

The current SDK version is `1.0.0`; the MCP server version is `0.2.1`. `hanpann_preview` defaults to `start_server=false`, which prepares a route only. Use `start_server=true` to start a server while keeping the MCP connection open.

## From a game to a playable page

The current workflow is local: create → validate → preview → test → package. The next platform milestone is package submission → isolated staging → human review → a shareable Hanpann game page → creator play statistics. A separate planned phase covers platform-managed ads, revenue accounting and creator payouts. There is no `submit` tool, automatic listing or guaranteed distribution in this release.

Hanpann's direction is informed by web-game platforms such as CrazyGames and Poki. Hanpann is an independent project with its own audience and roadmap; it is not affiliated with those platforms.

## Security and scope

- The stdio server runs locally and writes to the SDK workspace selected by `HANPANN_ROOT`.
- Game validation is a structural check. Running game tests or a preview executes that local game's code; these are not sandboxes for untrusted programs.
- Preview mode keeps platform login, production records and leaderboard submission out of the local workflow.
- Packaging rejects selected sensitive files, symbolic links and oversized payloads. Inspect a package before sharing it; checks do not certify all code as safe.
- This repository does not contain Hanpann's production application, existing game collection, authentication system, user data or advertising/payment backend.

## Development

```bash
npm test
npm run build
npm run mcp:package-smoke
npm run mcp:package-smoke -- --published
npm run check:release
```

The tarball smoke test installs into a temporary directory and exercises cwd discovery and the Claude Code/Cursor JSON examples with all six tools, duplicate-create rejection, game tests and payload checksums. It uses the official MCP client SDK and does not launch host apps. `--published` downloads the exact released version from npm before running the same checks. The published 0.2.0 package passed this workflow on Windows and Linux. Browser rendering and each host's approval flow require separate checks.

## License

MIT, for the code and templates in this repository. See [LICENSE](./LICENSE). Hanpann's private service is separate. This toolkit does not require you to publish your original game source or transfer its ownership to Hanpann. Keep applicable notices for reused toolkit code and check licenses for your own third-party assets. Any future hosting or monetization program will have separate participation terms.
