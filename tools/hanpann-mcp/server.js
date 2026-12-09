import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { basename } from 'node:path';
import * as z from 'zod/v4';
import {
    catalogHanpann,
    createHanpannGame,
    packageHanpannGame,
    previewHanpannGame,
    SUPPORTED_CATEGORIES,
    testHanpannGame,
    validateHanpannGame,
} from './lib/hanpann-tools.js';

function success(data) {
    return {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        structuredContent: data,
    };
}

function failure(error) {
    const data = { ok: false, error: { message: error instanceof Error ? error.message : String(error) } };
    return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        structuredContent: data,
    };
}

function safe(handler) {
    return async (input) => {
        try { return success({ ok: true, data: await handler(input) }); }
        catch (error) { return failure(error); }
    };
}

export function buildHanpannMcpServer() {
    const server = new McpServer({ name: 'hanpann-creator', version: '0.2.2' });

    server.registerTool('hanpann_catalog', {
        title: 'Hanpann SDK catalog',
        description: 'Read Hanpann SDK capabilities, templates and the current game catalog. This tool does not modify files.',
        inputSchema: z.object({
            include_games: z.boolean().default(true).describe('Include the current Hanpann game list.'),
        }),
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    }, safe(({ include_games }) => catalogHanpann({ includeGames: include_games })));

    server.registerTool('hanpann_create_game', {
        title: 'Create Hanpann SDK game',
        description: 'Create a new non-overwriting Hanpann SDK v1 game starter inside the allowed games directory.',
        inputSchema: z.object({
            game_id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).describe('Unique lowercase kebab-case game id.'),
            name_ko: z.string().min(1).max(80).describe('Korean display name.'),
            name_en: z.string().min(1).max(80).describe('English display name.'),
            category: z.enum(SUPPORTED_CATEGORIES).default('puzzle'),
            template: z.literal('native-basic').default('native-basic'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    }, safe((input) => createHanpannGame({
        gameId: input.game_id,
        nameKo: input.name_ko,
        nameEn: input.name_en,
        category: input.category,
        template: input.template,
    })));

    server.registerTool('hanpann_validate', {
        title: 'Validate Hanpann SDK game',
        description: 'Synchronize SDK manifests and validate one local Hanpann game without running or publishing it.',
        inputSchema: z.object({
            game_id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
            sync: z.boolean().default(true).describe('Regenerate SDK registries before validation.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, safe((input) => validateHanpannGame({ gameId: input.game_id, sync: input.sync })));

    server.registerTool('hanpann_preview', {
        title: 'Preview Hanpann SDK game',
        description: 'Prepare an isolated preview URL, or start a local Vite preview server without opening a browser.',
        inputSchema: z.object({
            game_id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
            start_server: z.boolean().default(false).describe('Start a local server and return its URL. False only prepares the preview route.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, safe((input) => previewHanpannGame({ gameId: input.game_id, startServer: input.start_server })));

    server.registerTool('hanpann_test', {
        title: 'Test Hanpann SDK game',
        description: 'Validate and run fixed Node tests for one Hanpann game. It never accepts an arbitrary command.',
        inputSchema: z.object({
            game_id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
            include_platform_tests: z.boolean().default(false).describe('Also run the full Hanpann platform test suite.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, safe((input) => testHanpannGame({ gameId: input.game_id, includePlatformTests: input.include_platform_tests })));

    server.registerTool('hanpann_package', {
        title: 'Package Hanpann SDK game',
        description: 'Validate, test and create a local content-addressed package with SHA-256 checksums. It does not upload or publish.',
        inputSchema: z.object({
            game_id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, safe((input) => packageHanpannGame({ gameId: input.game_id })));

    return server;
}

export function startHanpannMcpServer() {
    console.error('Hanpann Creator MCP 0.2.2 listening on stdio.');
    // A host closes stdin to shut a stdio server down. A running preview keeps the event loop alive,
    // so exit explicitly; the exit handler in preview-sdk-game.mjs then stops the preview servers.
    process.stdin.once('end', () => process.exit(0));
    process.stdin.once('close', () => process.exit(0));
    return serveStdio(() => buildHanpannMcpServer());
}

if (process.argv[1] && basename(process.argv[1]) === 'server.js') {
    startHanpannMcpServer();
}
