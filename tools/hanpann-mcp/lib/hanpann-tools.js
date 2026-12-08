import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from '../../../platform/config/game_catalog.js';
import { checkSdkGame } from '../../../scripts/check-sdk-game.mjs';
import { createSdkGame } from '../../../scripts/create-sdk-game.mjs';
import { packageSdkGame } from '../../../scripts/package-sdk-game.mjs';
import { prepareSdkPreview, startSdkPreviewServer } from '../../../scripts/preview-sdk-game.mjs';
import { readSdkManifests, syncSdkGames } from '../../../scripts/sync-sdk-games.mjs';
import { testSdkGame } from '../../../scripts/test-sdk-game.mjs';

const MODULE_DIRECTORY = dirname(fileURLToPath(import.meta.url));

function findWorkspace(start) {
    let current = resolve(start);
    while (true) {
        if (existsSync(join(current, 'shared', 'interfaces.js')) && existsSync(join(current, 'games'))) return current;
        const parent = dirname(current);
        if (parent === current) return null;
        current = parent;
    }
}

export function resolveHanpannRoot() {
    if (process.env.HANPANN_ROOT) return resolve(process.env.HANPANN_ROOT);
    return findWorkspace(process.cwd()) || findWorkspace(MODULE_DIRECTORY) || resolve(process.cwd());
}

function resolveTemplateRoot(root) {
    if (process.env.HANPANN_TEMPLATE_ROOT) return resolve(process.env.HANPANN_TEMPLATE_ROOT);
    const candidates = [
        join(root, 'sdk', 'templates', 'native-basic'),
        join(MODULE_DIRECTORY, '..', 'templates', 'native-basic'),
        join(MODULE_DIRECTORY, 'templates', 'native-basic'),
    ];
    for (const candidate of candidates) if (existsSync(candidate)) return resolve(candidate);
    return resolve(candidates[0]);
}

export const HANPANN_ROOT = resolveHanpannRoot();
export const HANPANN_TEMPLATE_ROOT = resolveTemplateRoot(HANPANN_ROOT);
export const SUPPORTED_CATEGORIES = ['puzzle', 'arcade', 'strategy', 'chance'];

function relativeToRoot(path, root = HANPANN_ROOT) {
    return relative(root, path).replaceAll('\\', '/');
}

export async function catalogHanpann({ includeGames = true, root = HANPANN_ROOT, templateRoot = resolveTemplateRoot(root) } = {}) {
    const manifests = await readSdkManifests({ root });
    const sdkById = new Map(manifests.map((manifest) => [manifest.id, manifest]));
    const templates = (await readdir(dirname(templateRoot), { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
    // A long-lived MCP process must include games created after its initial import.
    const catalogGames = [...GAMES];
    const knownIds = new Set(catalogGames.map((game) => game.id));
    for (const manifest of manifests) {
        if (!knownIds.has(manifest.id)) catalogGames.push({
            id: manifest.id, title: manifest.name.en, titleKo: manifest.name.ko,
            category: manifest.category, indexable: manifest.indexable,
        });
    }
    const games = includeGames ? catalogGames.map((game) => {
        const sdk = sdkById.get(game.id);
        return {
            id: game.id,
            nameKo: sdk?.name.ko || game.titleKo || game.title,
            nameEn: sdk?.name.en || game.title,
            category: game.category,
            source: sdk ? 'sdk-manifest' : 'built-in',
            indexable: Boolean(game.indexable),
        };
    }) : undefined;
    return {
        sdkVersion: '1.0.0',
        mcpVersion: '0.2.1',
        supportedCategories: SUPPORTED_CATEGORIES,
        templates,
        sdkGameCount: manifests.length,
        ...(games && { games }),
    };
}

export async function createHanpannGame({
    gameId,
    nameKo,
    nameEn,
    category = 'puzzle',
    template = 'native-basic',
    root = HANPANN_ROOT,
    templateRoot = resolveTemplateRoot(root),
} = {}) {
    if (template !== 'native-basic') throw new Error('Only the native-basic template is supported in MCP v0.2.');
    if (!existsSync(join(root, 'shared', 'interfaces.js'))) {
        throw new Error('Run Hanpann Creator inside a Hanpann SDK workspace containing shared/interfaces.js.');
    }
    const created = await createSdkGame({ gameId, nameKo, nameEn, category, root, templateRoot });
    return {
        gameId: created.gameId,
        nameKo: created.nameKo,
        nameEn: created.nameEn,
        category: created.category,
        template,
        destination: relativeToRoot(created.destination, root),
        createdFiles: created.createdFiles.map((path) => relativeToRoot(path, root)),
        nextActions: [
            `npm run sdk:preview -- ${created.gameId}`,
            `npm run sdk:check -- ${created.gameId}`,
        ],
    };
}

export async function validateHanpannGame({ gameId, sync = true, root = HANPANN_ROOT } = {}) {
    if (sync) await syncSdkGames({ root });
    const report = await checkSdkGame(gameId, { root });
    return {
        gameId: report.gameId,
        target: report.relativeTarget || relativeToRoot(report.target, root),
        valid: report.errors.length === 0,
        errors: report.errors,
        warnings: report.warnings,
        passedChecks: report.passed,
        summary: {
            errors: report.errors.length,
            warnings: report.warnings.length,
            passed: report.passed.length,
        },
        nextActions: report.errors.length
            ? ['Fix every error, then run hanpann_validate again.']
            : [`npm run sdk:preview -- ${report.gameId}`],
    };
}

export async function previewHanpannGame({ gameId, startServer = false, root = HANPANN_ROOT } = {}) {
    const preview = startServer
        ? await startSdkPreviewServer(gameId, { root })
        : await prepareSdkPreview(gameId, { root });
    return {
        gameId,
        url: startServer ? preview.url : preview.url,
        isolated: true,
        started: startServer,
        ...(preview.pid && { pid: preview.pid }),
        ...(preview.reused !== undefined && { reused: preview.reused }),
        nextActions: startServer
            ? ['Open the returned local URL in a browser.', `Run hanpann_test for ${gameId} after visual inspection.`]
            : [`npm run sdk:preview -- ${gameId}`, `Call hanpann_preview with start_server=true to start a local server.`],
    };
}

export async function testHanpannGame({ gameId, includePlatformTests = false, root = HANPANN_ROOT } = {}) {
    const report = await testSdkGame(gameId, { root, includePlatformTests });
    return {
        ...report,
        nextActions: report.ok
            ? [`Run hanpann_package for ${gameId}.`]
            : ['Fix validation or test failures, then run hanpann_test again.'],
    };
}

export async function packageHanpannGame({ gameId, root = HANPANN_ROOT } = {}) {
    const packaged = await packageSdkGame(gameId, { root });
    return {
        ...packaged,
        packageDirectory: relativeToRoot(packaged.packageDirectory, root),
        nextActions: [
            'Inspect hanpann-package.json and checksums.sha256 before sharing the package.',
            'This package has not been uploaded or published.',
        ],
    };
}
