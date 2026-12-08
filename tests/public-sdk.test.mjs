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
    const client = new Client({ name: 'hanpann-public-test', version: '0.2.0' });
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
