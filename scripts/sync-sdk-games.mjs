import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CATEGORIES = new Set(['puzzle', 'arcade', 'strategy', 'chance']);
const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const IMAGE_PATTERN = /^\/images\/cards\/[a-z0-9-]+\.(?:svg|png|webp|jpe?g)$/;

function fail(path, message) { throw new Error(`${path}: ${message}`); }
function cleanText(value, path, max = 240) {
    if (typeof value !== 'string') fail(path, 'must be a string.');
    const text = value.replace(/\s+/g, ' ').trim();
    if (!text || text.length > max) fail(path, `must contain 1–${max} characters.`);
    if (/[<>\u0000-\u001f]/.test(text)) fail(path, 'contains HTML or control characters.');
    return text;
}
function localized(value, path) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'must contain ko and en strings.');
    return { ko: cleanText(value.ko, `${path}.ko`), en: cleanText(value.en, `${path}.en`) };
}

export function validateManifest(raw, { folder, root = PROJECT_ROOT } = {}) {
    const path = `games/${folder}/game.manifest.json`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(path, 'must be a JSON object.');
    if (raw.manifestVersion !== 1) fail(`${path}.manifestVersion`, 'must be 1.');
    if (!ID_PATTERN.test(raw.id || '') || raw.id !== folder) fail(`${path}.id`, `must be kebab-case and match "${folder}".`);
    if (!CATEGORIES.has(raw.category)) fail(`${path}.category`, `must be one of: ${[...CATEGORIES].join(', ')}.`);
    const icon = cleanText(raw.icon, `${path}.icon`, 4);
    if (!IMAGE_PATTERN.test(raw.image || '') || !raw.image.includes(`/${raw.id}.`)) fail(`${path}.image`, 'must match /images/cards/<game-id>.<image>.');
    const imageFile = join(root, 'public', ...raw.image.split('/').filter(Boolean));
    if (!existsSync(imageFile)) fail(`${path}.image`, `file does not exist: ${raw.image}`);
    if (raw.updated !== undefined && !/^20\d{2}-\d{2}-\d{2}$/.test(raw.updated)) fail(`${path}.updated`, 'must use YYYY-MM-DD.');
    const related = raw.related ?? [];
    if (!Array.isArray(related) || related.length > 6 || related.some((id) => !ID_PATTERN.test(id)) || new Set(related).size !== related.length) fail(`${path}.related`, 'must contain up to 6 unique game ids.');
    return {
        id: raw.id, name: localized(raw.name, `${path}.name`),
        description: localized(raw.description, `${path}.description`), guide: localized(raw.guide, `${path}.guide`),
        category: raw.category, icon, image: raw.image, indexable: Boolean(raw.indexable),
        ...(raw.updated && { updated: raw.updated }), related,
    };
}

export async function readSdkManifests({ root = PROJECT_ROOT } = {}) {
    const gamesRoot = join(root, 'games');
    if (!existsSync(gamesRoot)) return [];
    const entries = (await readdir(gamesRoot, { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
    const manifests = [];
    for (const entry of entries) {
        const manifestPath = join(gamesRoot, entry.name, 'game.manifest.json');
        if (!existsSync(manifestPath)) continue;
        let raw;
        try { raw = JSON.parse(await readFile(manifestPath, 'utf8')); }
        catch (error) { fail(`games/${entry.name}/game.manifest.json`, `invalid JSON (${error.message}).`); }
        if (!existsSync(join(gamesRoot, entry.name, 'index.js'))) fail(`games/${entry.name}`, 'index.js is required.');
        manifests.push(validateManifest(raw, { folder: entry.name, root }));
    }
    return manifests;
}

function js(value) { return JSON.stringify(value, null, 4).replaceAll('<', '\\u003c'); }

export async function syncSdkGames({ root = PROJECT_ROOT } = {}) {
    const manifests = await readSdkManifests({ root });
    const catalogPath = join(root, 'platform', 'config', 'generated_sdk_catalog.js');
    const modulesPath = join(root, 'games', 'generated_sdk_modules.js');
    await mkdir(dirname(catalogPath), { recursive: true });
    await mkdir(dirname(modulesPath), { recursive: true });
    const games = manifests.map((m) => ({
        id: m.id, title: m.name.en, titleKo: m.name.ko, category: m.category, icon: m.icon, image: m.image,
        blurb: m.description.ko, ...(m.indexable && { indexable: true }), ...(m.updated && { updated: m.updated }), ...(m.related.length && { related: m.related }),
    }));
    const messages = { ko: {}, en: {} };
    for (const m of manifests) {
        const key = m.id.replaceAll('-', '_');
        for (const locale of ['ko', 'en']) {
            messages[locale][`game_title_${key}`] = m.name[locale];
            messages[locale][`game_desc_${key}`] = m.description[locale];
            messages[locale][`game_guide_${key}`] = m.guide[locale];
        }
    }
    await writeFile(catalogPath, `// Generated by scripts/sync-sdk-games.mjs. Do not edit by hand.\nexport const SDK_GAMES = ${js(games)};\nexport const SDK_MESSAGES = ${js(messages)};\n`, 'utf8');
    const imports = manifests.map((m, i) => `import sdkGame${i} from './${m.id}/index.js';`).join('\n');
    await writeFile(modulesPath, `// Generated by scripts/sync-sdk-games.mjs. Do not edit by hand.\n${imports}${imports ? '\n' : ''}export const SDK_GAME_MODULES = [${manifests.map((_, i) => `sdkGame${i}`).join(', ')}];\n`, 'utf8');
    return { manifests, catalogPath, modulesPath };
}

if (process.argv[1] && basename(process.argv[1]) === 'sync-sdk-games.mjs') {
    const json = process.argv.includes('--json');
    try {
        const { manifests, catalogPath, modulesPath } = await syncSdkGames();
        if (json) console.log(JSON.stringify({ ok: true, data: { manifests, catalogPath, modulesPath } }));
        else {
            console.log(`Synced ${manifests.length} SDK game manifest(s).`);
            for (const m of manifests) console.log(`- ${m.id}: ${m.name.ko} / ${m.name.en}`);
        }
    } catch (error) {
        if (json) console.log(JSON.stringify({ ok: false, error: { code: 'sync_failed', message: error.message } }));
        else console.error(`SDK sync failed: ${error.message}`);
        process.exitCode = 1;
    }
}
