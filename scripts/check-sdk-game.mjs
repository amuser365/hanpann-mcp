import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const REQUIRED_ENGINE_METHODS = ['initialize', 'isValidMove', 'applyMove', 'checkGameOver'];
const REQUIRED_UI_METHODS = ['render', 'bindEvents', 'destroy'];

async function filesUnder(directory) {
    const result = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) result.push(...await filesUnder(path));
        else result.push(path);
    }
    return result;
}

function hasMethod(source, name) {
    return new RegExp(`(?:^|\\s)${name}\\s*\\(`, 'm').test(source);
}

function result(level, code, message, file = null) {
    return { level, code, message, file };
}

export async function checkSdkGame(target, options = {}) {
    const root = resolve(options.root || PROJECT_ROOT);
    const rawTarget = String(target || '').trim();
    const directory = resolve(root, rawTarget.includes('/') || rawTarget.includes('\\') ? rawTarget : join('games', rawTarget));
    const report = { target: directory, gameId: basename(directory), errors: [], warnings: [], passed: [] };
    const add = (item) => report[item.level === 'error' ? 'errors' : item.level === 'warning' ? 'warnings' : 'passed'].push(item);

    if (!existsSync(directory)) {
        add(result('error', 'directory.missing', `Game directory does not exist: ${directory}`));
        return report;
    }
    const allFiles = await filesUnder(directory);
    const jsFiles = allFiles.filter((file) => ['.js', '.mjs'].includes(extname(file)) && !file.endsWith('.test.js') && !file.endsWith('.test.mjs'));
    const testFiles = allFiles.filter((file) => /\.test\.(?:m?js)$/.test(file));
    const indexPath = join(directory, 'index.js');
    if (!existsSync(indexPath)) {
        add(result('error', 'module.index', 'index.js is required.'));
        return report;
    }
    const indexSource = await readFile(indexPath, 'utf8');
    const idMatch = indexSource.match(/\bid\s*:\s*['"]([^'"]+)['"]/);
    if (!idMatch) add(result('error', 'module.id', 'GameModule must declare a literal id.', indexPath));
    else if (idMatch[1] !== report.gameId) add(result('error', 'module.id-mismatch', `Module id "${idMatch[1]}" must match directory "${report.gameId}".`, indexPath));
    else add(result('pass', 'module.id', `Module id is ${idMatch[1]}.`, indexPath));

    for (const field of ['engine', 'ui', 'configSchema']) {
        if (!new RegExp(`\\b${field}\\s*[:,]`).test(indexSource)) add(result(field === 'configSchema' ? 'warning' : 'error', `module.${field}`, `GameModule is missing ${field}.`, indexPath));
        else add(result('pass', `module.${field}`, `GameModule declares ${field}.`, indexPath));
    }
    if (!/\bpersistence\s*:/.test(indexSource)) add(result('warning', 'persistence.missing', 'Declare persistence version and summarize for consistent saves and records.', indexPath));
    else {
        if (!/\bversion\s*:\s*\d+/.test(indexSource)) add(result('warning', 'persistence.version', 'persistence.version should be a positive integer.', indexPath));
        if (!/\bsummarize\s*:/.test(indexSource)) add(result('warning', 'persistence.summarize', 'persistence.summarize should return score and stage.', indexPath));
    }

    const sources = await Promise.all(jsFiles.map(async (file) => ({ file, source: await readFile(file, 'utf8') })));
    const engineSources = sources.filter(({ file, source }) => /engine/i.test(basename(file)) || /extends\s+GameEngine/.test(source));
    const uiSources = sources.filter(({ file, source }) => /(?:^|[_-])ui/i.test(basename(file)) || /extends\s+GameUI/.test(source));
    const engineText = engineSources.map(({ source }) => source).join('\n');
    const uiText = uiSources.map(({ source }) => source).join('\n');

    if (!engineSources.length) add(result('error', 'engine.file', 'Could not find an Engine source file.'));
    for (const method of REQUIRED_ENGINE_METHODS) {
        if (!hasMethod(engineText, method)) add(result('error', `engine.${method}`, `Engine must implement ${method}().`));
        else add(result('pass', `engine.${method}`, `Engine implements ${method}().`));
    }
    if (!uiSources.length) add(result('error', 'ui.file', 'Could not find a UI source file.'));
    for (const method of REQUIRED_UI_METHODS) {
        if (!hasMethod(uiText, method)) add(result('error', `ui.${method}`, `UI must implement ${method}().`));
        else add(result('pass', `ui.${method}`, `UI implements ${method}().`));
    }

    const cleanupPairs = [
        ['setInterval', 'clearInterval', 'interval'],
        ['setTimeout', 'clearTimeout', 'timeout'],
        ['AudioContext', '.close(', 'audio context'],
    ];
    for (const [creates, clears, label] of cleanupPairs) {
        if (uiText.includes(creates) && !uiText.includes(clears)) add(result('error', `cleanup.${label.replace(' ', '-')}`, `UI creates ${label} resources but no ${clears} cleanup was found.`));
    }
    // A one-shot requestAnimationFrame used for a CSS retrigger does not need cancellation.
    // Stored frame handles normally indicate a loop or pending resource that destroy() must cancel.
    if (/(?:this\.[A-Za-z_$][\w$]*|\b[A-Za-z_$][\w$]*)\s*=\s*requestAnimationFrame\s*\(/.test(uiText) && !uiText.includes('cancelAnimationFrame')) {
        add(result('error', 'cleanup.animation-frame', 'UI stores an animation frame handle but no cancelAnimationFrame cleanup was found.'));
    }
    if (/(?:window|document)\.addEventListener/.test(uiText) && !/(?:removeEventListener|AbortController)/.test(uiText)) {
        add(result('error', 'cleanup.global-events', 'Global events need removeEventListener() or AbortController cleanup.'));
    }
    if (!testFiles.length) add(result('error', 'tests.missing', 'At least one *.test.js or *.test.mjs file is required.'));
    else add(result('pass', 'tests.present', `${testFiles.length} test file(s) found.`));

    const requireRegistration = options.requireRegistration ?? directory.startsWith(resolve(root, 'games'));
    if (requireRegistration) {
        const id = report.gameId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const manifestPath = join(directory, 'game.manifest.json');
        const mainPath = join(root, 'main.js');
        const catalogPath = join(root, 'platform', 'config', 'game_catalog.js');
        const mainSource = existsSync(mainPath) ? await readFile(mainPath, 'utf8') : '';
        const catalogSource = existsSync(catalogPath) ? await readFile(catalogPath, 'utf8') : '';
        if (existsSync(manifestPath)) {
            const modulesPath = join(root, 'games', 'generated_sdk_modules.js');
            const generatedCatalogPath = join(root, 'platform', 'config', 'generated_sdk_catalog.js');
            const modulesSource = existsSync(modulesPath) ? await readFile(modulesPath, 'utf8') : '';
            const generatedCatalog = existsSync(generatedCatalogPath) ? await readFile(generatedCatalogPath, 'utf8') : '';
            if (!modulesSource.includes(`'./${report.gameId}/index.js'`)) add(result('error', 'manifest.sync-module', 'Run npm run sdk:sync to generate the module registry.'));
            else add(result('pass', 'manifest.sync-module', 'Generated module registry includes this game.'));
            if (!new RegExp(`"id"\\s*:\\s*"${id}"`).test(generatedCatalog)) add(result('error', 'manifest.sync-catalog', 'Run npm run sdk:sync to generate catalog metadata.'));
            else add(result('pass', 'manifest.sync-catalog', 'Generated catalog includes this game.'));
        } else {
            const importMatch = mainSource.match(new RegExp(`import\\s+(\\w+)\\s+from\\s+['"]\\./games/${id}/index\\.js['"]`));
            if (!importMatch) add(result('error', 'platform.import', `main.js must import ./games/${report.gameId}/index.js.`));
            else if (!new RegExp(`gameManager\\.registerModule\\(\\s*${importMatch[1]}\\s*\\)`).test(mainSource)) add(result('error', 'platform.register', `main.js imports ${importMatch[1]} but does not register it.`));
            else add(result('pass', 'platform.register', 'Game is imported and registered in main.js.'));
            if (!new RegExp(`\\bid\\s*:\\s*['"]${id}['"]`).test(catalogSource)) add(result('error', 'catalog.entry', 'Game is missing from game_catalog.js.'));
            else add(result('pass', 'catalog.entry', 'Catalog entry exists.'));
        }
        const cardRoot = join(root, 'public', 'images', 'cards');
        const thumbnail = ['.svg', '.png', '.webp', '.jpg', '.jpeg'].find((extension) => existsSync(join(cardRoot, `${report.gameId}${extension}`)));
        if (!thumbnail) add(result('error', 'catalog.thumbnail', `Add public/images/cards/${report.gameId}.svg or another supported image.`));
        else add(result('pass', 'catalog.thumbnail', `Thumbnail found (${report.gameId}${thumbnail}).`));
    }

    report.relativeTarget = relative(root, directory) || '.';
    return report;
}

export function formatReport(report) {
    const lines = [`Hanpann SDK v1 check: ${report.relativeTarget || report.target}`];
    for (const item of report.errors) lines.push(`ERROR [${item.code}] ${item.message}`);
    for (const item of report.warnings) lines.push(`WARN  [${item.code}] ${item.message}`);
    lines.push(`Result: ${report.errors.length} error(s), ${report.warnings.length} warning(s), ${report.passed.length} check(s) passed.`);
    return lines.join('\n');
}

async function main() {
    const json = process.argv.includes('--json');
    const target = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
    if (!target || process.argv.includes('--help')) {
        const message = 'Usage: npm run sdk:check -- <game-id|games/path> [--json]';
        console.log(json ? JSON.stringify({ ok: false, error: { code: 'usage', message } }) : message);
        process.exitCode = target ? 0 : 1;
        return;
    }
    try {
        const report = await checkSdkGame(target);
        if (json) console.log(JSON.stringify({ ok: report.errors.length === 0, data: report }));
        else console.log(formatReport(report));
        if (report.errors.length) process.exitCode = 1;
    } catch (error) {
        if (json) console.log(JSON.stringify({ ok: false, error: { code: 'check_failed', message: error.message } }));
        else console.error(`SDK check failed: ${error.message}`);
        process.exitCode = 1;
    }
}

if (process.argv[1] && basename(process.argv[1]) === 'check-sdk-game.mjs') await main();

