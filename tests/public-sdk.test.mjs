import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createHanpannGame, catalogHanpann, validateHanpannGame } from '../tools/hanpann-mcp/lib/hanpann-tools.js';
import { buildHanpannMcpServer } from '../tools/hanpann-mcp/server.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
async function withWorkspace(fn) {
    const workspace = await mkdtemp(join(tmpdir(), 'hanpann-public-test-'));
    try {
        await mkdir(join(workspace, 'shared'));
        await mkdir(join(workspace, 'games'));
        await cp(join(root, 'shared', 'interfaces.js'), join(workspace, 'shared', 'interfaces.js'));
        await fn(workspace);
    } finally {
        assert.equal(dirname(resolve(workspace)), resolve(tmpdir()));
        await rm(workspace, { recursive: true, force: true });
    }
}
const create = (workspace, gameId = 'public-tap') => createHanpannGame({
    root: workspace, templateRoot: join(root, 'sdk', 'templates', 'native-basic'),
    gameId, nameKo: '공개 탭', nameEn: 'Public Tap', category: 'arcade',
});

test('the public workspace creates and validates a game without private files', async () => {
    await withWorkspace(async (workspace) => {
        const made = await create(workspace);
        assert.equal(made.destination, 'games/public-tap');
        const report = await validateHanpannGame({ root: workspace, gameId: 'public-tap' });
        assert.equal(report.valid, true, JSON.stringify(report.errors));
        const manifest = JSON.parse(await readFile(join(workspace, 'games', 'public-tap', 'game.manifest.json')));
        assert.equal(manifest.name.ko, '공개 탭');
    });
});

test('a running catalog includes games created after module import', async () => {
    await withWorkspace(async (workspace) => {
        await create(workspace);
        const catalog = await catalogHanpann({
            root: workspace, includeGames: true, templateRoot: join(root, 'sdk', 'templates', 'native-basic'),
        });
        const game = catalog.games.find((item) => item.id === 'public-tap');
        assert.equal(game?.source, 'sdk-manifest');
        assert.equal(game?.nameKo, '공개 탭');
    });
});

test('duplicate and traversal creation are rejected without overwriting a game', async () => {
    await withWorkspace(async (workspace) => {
        await create(workspace);
        const engine = join(workspace, 'games', 'public-tap', 'engine.js');
        const before = await readFile(engine, 'utf8');
        await assert.rejects(create(workspace), /overwrite/);
        assert.equal(await readFile(engine, 'utf8'), before);
        await assert.rejects(create(workspace, '../escape'), /kebab-case/);
    });
});

test('the public source server exposes six tools and a working read-only catalog', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = buildHanpannMcpServer();
    const client = new Client({ name: 'hanpann-public-test', version: '0.2.2' });
    try {
        await server.connect(serverTransport);
        await client.connect(clientTransport);
        const names = (await client.listTools()).tools.map((item) => item.name).sort();
        assert.deepEqual(names, [
            'hanpann_catalog', 'hanpann_create_game', 'hanpann_package',
            'hanpann_preview', 'hanpann_test', 'hanpann_validate',
        ]);
        const result = await client.callTool({ name: 'hanpann_catalog', arguments: { include_games: false } });
        assert.equal(result.structuredContent?.ok, true);
        assert.equal(result.structuredContent.data.sdkVersion, '1.0.0');
    } finally {
        await client.close();
        await server.close();
    }
});

test('package move falls back to copy when the build directory is held by a watcher', async () => {
    const { moveDirectory } = await import('../scripts/package-sdk-game.mjs');
    const { watch } = await import('node:fs');
    const { writeFile } = await import('node:fs/promises');
    const { existsSync } = await import('node:fs');
    const base = await mkdtemp(join(tmpdir(), 'hanpann-move-test-'));
    try {
        const source = join(base, '.building-x');
        const destination = join(base, 'final-x');
        await mkdir(join(source, 'payload'), { recursive: true });
        await writeFile(join(source, 'payload', 'a.txt'), 'payload');
        await writeFile(join(source, 'checksums.sha256'), 'sum\n');
        const watcher = watch(join(source, 'payload'));
        let renameCalls = 0;
        // Force the Windows lock condition on every platform.
        const lockedRename = async () => {
            renameCalls += 1;
            throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });
        };
        try {
            const result = await moveDirectory(source, destination, { renameFn: lockedRename });
            assert.equal(result.method, 'copy');
            assert.equal(result.renameError, 'EPERM');
            assert.ok(renameCalls > 1, 'rename is retried before falling back');
        } finally {
            watcher.close();
        }
        assert.equal(await readFile(join(destination, 'payload', 'a.txt'), 'utf8'), 'payload');
        assert.equal(await readFile(join(destination, 'checksums.sha256'), 'utf8'), 'sum\n');
        assert.equal(existsSync(source), false);

        const other = join(base, 'other');
        await mkdir(other);
        await assert.rejects(
            moveDirectory(other, join(base, 'never'), {
                renameFn: async () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); },
            }),
            /ENOENT/,
        );
    } finally {
        await rm(base, { recursive: true, force: true });
    }
});

test('package results report how the build directory was moved', async () => {
    const { packageSdkGame } = await import('../scripts/package-sdk-game.mjs');
    await withWorkspace(async (workspace) => {
        await create(workspace, 'move-report');
        const first = await packageSdkGame('move-report', { root: workspace, runTests: false });
        assert.equal(first.reused, false);
        assert.equal(first.moveMethod, 'rename');
        assert.equal(first.moveFallback, undefined);
        const again = await packageSdkGame('move-report', { root: workspace, runTests: false });
        assert.equal(again.reused, true);
        assert.equal(again.moveMethod, 'reused');
        assert.equal(again.packageHash, first.packageHash);
    });
});

test('the stdio server exits when the host closes stdin, even while a preview holds the event loop', async () => {
    const { spawn } = await import('node:child_process');
    const serverUrl = new URL('../tools/hanpann-mcp/server.js', import.meta.url).href;
    // The interval stands in for a running preview server; the exit handler is where previews are stopped.
    const script = `import { startHanpannMcpServer } from ${JSON.stringify(serverUrl)};
setInterval(() => {}, 1000);
process.on('exit', () => process.stderr.write('EXIT_HANDLER_RAN\\n'));
startHanpannMcpServer();`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    await new Promise((resolveReady, reject) => {
        const timer = setTimeout(() => reject(new Error(`server did not start: ${stderr}`)), 10000);
        child.stderr.on('data', () => { if (stderr.includes('listening on stdio')) { clearTimeout(timer); resolveReady(); } });
    });
    child.stdin.end();
    const code = await new Promise((resolveExit, reject) => {
        const timer = setTimeout(() => { child.kill(); reject(new Error('server kept running after stdin closed')); }, 5000);
        child.once('exit', (exitCode) => { clearTimeout(timer); resolveExit(exitCode); });
    });
    assert.equal(code, 0);
    assert.match(stderr, /EXIT_HANDLER_RAN/);
});
