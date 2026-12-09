import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const run = promisify(execFile);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const packageRoot = root;
const packOutput = join(root, 'output', 'npm-packages');
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('npm_execpath is unavailable. Run this smoke test through npm.');
// `npm publish --dry-run` runs this script through prepublishOnly with
// npm_config_dry_run=true in the environment. Nested `npm pack`/`npm install`
// would inherit it, write nothing, and let a stale tarball pass the checks.
const npmEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^npm_config_dry_run$/i.test(key)));
const runNpm = (args, options) => run(process.execPath, [npmCli, ...args], { timeout: 120_000, env: npmEnv, ...options });
const expectedTools = [
    'hanpann_catalog', 'hanpann_create_game', 'hanpann_package',
    'hanpann_preview', 'hanpann_test', 'hanpann_validate',
];
const portable = (path) => path.replaceAll('\\', '/');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

async function prepareWorkspace(workspace) {
    await mkdir(join(workspace, 'shared'), { recursive: true });
    await mkdir(join(workspace, 'games'), { recursive: true });
    await writeFile(join(workspace, 'package.json'), `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n`);
    await cp(join(root, 'shared', 'interfaces.js'), join(workspace, 'shared', 'interfaces.js'));
}

async function exampleConfig(profile, installRoot, workspace, configPath) {
    let json = await readFile(join(root, 'sdk', 'mcp-examples', `${profile}.mcp.json`), 'utf8');
    for (const [token, value] of Object.entries({
        __NODE_EXECUTABLE__: portable(process.execPath),
        __MCP_INSTALL_ROOT__: portable(installRoot),
        __HANPANN_ROOT__: portable(workspace),
    })) json = json.replaceAll(token, value);
    assert.doesNotMatch(json, /__[A-Z_]+__/, 'Unresolved configuration placeholder.');
    await mkdir(dirname(configPath), { recursive: true });
    await writeFile(configPath, json, 'utf8');
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    assert.deepEqual(Object.keys(config.mcpServers), ['hanpann-creator']);
    const server = config.mcpServers['hanpann-creator'];
    assert.equal(server.type, profile === 'claude-code' ? 'stdio' : undefined);
    assert.equal(server.cwd, undefined, 'Examples must not depend on Codex-specific cwd.');
    assert.equal(isAbsolute(server.command), true);
    assert.equal(isAbsolute(server.args[0]), true);
    assert.equal(resolve(server.env.HANPANN_ROOT), resolve(workspace));
    return server;
}

async function verifyPayload(workspace, packaged) {
    assert.match(packaged.packageDirectory, /^output\/sdk-packages\/[a-z0-9-]+$/);
    const directory = join(workspace, ...packaged.packageDirectory.split('/'));
    const checksums = await readFile(join(directory, 'checksums.sha256'), 'utf8');
    const lines = checksums.trimEnd().split('\n');
    assert.equal(lines.length, packaged.files);
    for (const line of lines) {
        const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
        assert.ok(match, `Invalid checksum entry: ${line}`);
        const [, hash, path] = match;
        assert.equal(isAbsolute(path), false);
        assert.equal(path.split('/').includes('..'), false);
        assert.equal(sha256(await readFile(join(directory, 'payload', ...path.split('/')))), hash, path);
    }
    assert.equal(sha256(lines.join('\n')), packaged.packageHash);
    const metadata = JSON.parse(await readFile(join(directory, 'hanpann-package.json'), 'utf8'));
    assert.equal(metadata.packageHash, packaged.packageHash);
    assert.equal(metadata.gameId, packaged.gameId);
}

async function verifyConnection({ profile, server, cwd, workspace, gameId }) {
    // Exclude inherited overrides so each profile proves its own root/template selection.
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^HANPANN_(ROOT|TEMPLATE_ROOT)$/i.test(key)));
    const transport = new StdioClientTransport({
        command: server.command,
        args: server.args,
        cwd,
        env: { ...env, ...server.env },
        stderr: 'pipe',
    });
    let stderr = '';
    transport.stderr?.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-8192); });
    const client = new Client({ name: `hanpann-${profile}-smoke`, version: '0.2.2' });
    try {
        await client.connect(transport, { timeout: 15_000 });
        const listed = await client.listTools();
        assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), expectedTools);
        const call = async (name, args) => {
            const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 60_000 });
            assert.equal(result.isError, undefined, `${name} failed: ${result.content?.[0]?.text}`);
            assert.equal(result.structuredContent?.ok, true);
            return result.structuredContent.data;
        };

        const catalog = await call('hanpann_catalog', { include_games: false });
        assert.equal(catalog.sdkVersion, '1.0.0');
        assert.equal(catalog.mcpVersion, '0.2.2');
        assert.deepEqual(catalog.templates, ['native-basic']);
        const createArgs = {
            game_id: gameId, name_ko: '클라이언트 탭', name_en: 'Client Tap',
            category: 'arcade', template: 'native-basic',
        };
        await call('hanpann_create_game', createArgs);
        const enginePath = join(workspace, 'games', gameId, 'engine.js');
        const engineBefore = await readFile(enginePath, 'utf8');
        const duplicate = await client.callTool({ name: 'hanpann_create_game', arguments: createArgs });
        assert.equal(duplicate.isError, true, 'Duplicate creation must fail.');
        assert.equal(await readFile(enginePath, 'utf8'), engineBefore, 'Existing game was overwritten.');

        const validated = await call('hanpann_validate', { game_id: gameId, sync: true });
        assert.equal(validated.valid, true);
        const preview = await call('hanpann_preview', { game_id: gameId, start_server: false });
        assert.equal(preview.started, false);
        assert.equal(preview.isolated, true);
        assert.equal(preview.url, `/sdk/preview.html?game=${gameId}`);
        const tested = await call('hanpann_test', { game_id: gameId, include_platform_tests: false });
        assert.equal(tested.ok, true);
        assert.equal(tested.summary.failed, 0);
        assert.equal(tested.summary.tests, 2);
        const packaged = await call('hanpann_package', { game_id: gameId });
        await verifyPayload(workspace, packaged);
        return {
            profile, tools: expectedTools, sdkVersion: catalog.sdkVersion, mcpVersion: catalog.mcpVersion,
            createdGame: gameId, preview: 'route-only', tests: tested.summary,
            gamePackage: packaged.packageDirectory, checksumsVerified: packaged.files,
        };
    } catch (error) {
        throw new Error(`${profile}: ${error.message}${stderr ? `\nServer stderr: ${stderr}` : ''}`, { cause: error });
    } finally {
        await client.close().catch(() => {});
    }
}

// Start from an empty pack directory so only a tarball produced by this run can be verified.
await rm(packOutput, { recursive: true, force: true });
await mkdir(packOutput, { recursive: true });
const packageManifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
const registryPackage = process.argv.includes('--published')
    ? `${packageManifest.name}@${packageManifest.version}` : null;
const packed = await runNpm(['pack', ...(registryPackage ? [registryPackage] : []), '--json', '--pack-destination', packOutput], {
    cwd: packageRoot,
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
});
const jsonStart = Math.max(packed.stdout.lastIndexOf('\n['), packed.stdout.indexOf('['));
if (jsonStart < 0) throw new Error(`npm pack did not return JSON: ${packed.stdout}`);
const packReport = JSON.parse(packed.stdout.slice(jsonStart).trim());
const allowedPackageFile = /^(?:package\.json|README(?:\.ko)?\.md|ROADMAP\.md|LICENSE|CHANGELOG\.md|docs\/CLIENT_SETUP\.md|dist\/index\.js|sdk\/game-manifest\.schema\.json|templates\/native-basic\/(?:engine\.js|engine\.test\.js|game\.manifest\.json|index\.js|style\.css|thumbnail\.svg|ui\.js)\.tpl)$/;
for (const file of packReport[0].files) assert.match(file.path, allowedPackageFile, 'Unexpected file in public tarball.');
const tarball = join(packOutput, packReport[0].filename);
assert.equal(existsSync(tarball), true, `Missing tarball: ${tarball}`);

const temporaryRoot = await mkdtemp(join(tmpdir(), 'hanpann-mcp-clients-'));
try {
    const installRoot = join(temporaryRoot, 'runtime with spaces');
    const hostCwd = join(temporaryRoot, 'unrelated host cwd');
    await mkdir(installRoot, { recursive: true });
    await mkdir(hostCwd, { recursive: true });
    await writeFile(join(installRoot, 'package.json'), `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n`, 'utf8');
    await runNpm(['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], {
        cwd: installRoot,
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
    });

    const installedServer = join(installRoot, 'node_modules', 'hanpann-mcp', 'dist', 'index.js');
    assert.equal(existsSync(installedServer), true, 'Installed MCP entrypoint is missing.');
    const profiles = [];
    for (const profile of ['cwd-discovery', 'claude-code', 'cursor']) {
        const workspace = join(temporaryRoot, `${profile} SDK 한판 workspace`);
        await prepareWorkspace(workspace);
        const configPath = profile === 'cursor'
            ? join(workspace, '.cursor', 'mcp.json') : join(workspace, '.mcp.json');
        const server = profile === 'cwd-discovery'
            ? { command: process.execPath, args: [installedServer], env: {} }
            : await exampleConfig(profile, installRoot, workspace, configPath);
        const result = await verifyConnection({
            profile, server, workspace, cwd: profile === 'cwd-discovery' ? workspace : hostCwd,
            gameId: `${profile}-tap`,
        });
        profiles.push(result);
        console.error(`Passed ${profile}: 6 tools and checksummed local package.`);
    }

    console.log(JSON.stringify({
        ok: true,
        tarball: tarball.replaceAll('\\', '/'),
        packageBytes: packReport[0].size,
        ...(registryPackage && { registryPackage, integrity: packReport[0].integrity }),
        files: packReport[0].files.length,
        verification: 'MCP SDK using client configuration examples; host applications are not launched',
        profiles,
    }));
} finally {
    // Only remove the exact mkdtemp directory directly below the OS temp root.
    assert.equal(dirname(resolve(temporaryRoot)), resolve(tmpdir()));
    assert.match(relative(tmpdir(), temporaryRoot), /^hanpann-mcp-clients-[a-zA-Z0-9]+$/);
    await rm(temporaryRoot, { recursive: true, force: true });
}
