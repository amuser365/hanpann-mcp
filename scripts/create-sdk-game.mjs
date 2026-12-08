import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncSdkGames } from './sync-sdk-games.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TEMPLATE_ROOT = join(PROJECT_ROOT, 'sdk', 'templates', 'native-basic');

export function normalizeGameId(value) {
    return String(value || '').trim().toLowerCase();
}

export function isValidGameId(value) {
    return /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
}

export function classNameFor(gameId) {
    return gameId.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
}

function cleanDisplayName(value, label) {
    const text = String(value || '').trim();
    if (!text || text.length > 80) throw new Error(`${label} must be 1–80 characters.`);
    if (/[<'"`\\]|\$\{/.test(text)) throw new Error(`${label} cannot contain template or HTML control characters.`);
    return text;
}

function seoulDate() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
}

export async function createSdkGame({
    gameId,
    name,
    nameKo,
    nameEn,
    category = 'puzzle',
    root = PROJECT_ROOT,
    templateRoot = TEMPLATE_ROOT,
} = {}) {
    const id = normalizeGameId(gameId);
    if (!isValidGameId(id)) throw new Error('Game ID must be kebab-case, for example: jelly-pop');
    const fallbackName = id.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
    const englishName = cleanDisplayName(nameEn || name || fallbackName, 'English game name');
    const koreanName = cleanDisplayName(nameKo || name || englishName, 'Korean game name');
    const displayName = englishName;
    if (!['puzzle', 'arcade', 'strategy', 'chance'].includes(category)) {
        throw new Error('Category must be one of: puzzle, arcade, strategy, chance.');
    }

    const gamesRoot = resolve(root, 'games');
    const destination = resolve(gamesRoot, id);
    const relativeDestination = relative(gamesRoot, destination);
    if (!relativeDestination || relativeDestination.startsWith('..') || isAbsolute(relativeDestination)) throw new Error('Game path escaped the games directory.');
    if (existsSync(destination)) throw new Error(`Refusing to overwrite existing directory: ${destination}`);

    await mkdir(gamesRoot, { recursive: true });
    await mkdir(destination, { recursive: false });
    const replacements = {
        __GAME_ID__: id,
        __GAME_NAME__: displayName,
        __GAME_CLASS__: classNameFor(id),
        __TODAY__: seoulDate(),
    };
    const selectedTemplateRoot = resolve(templateRoot || TEMPLATE_ROOT);
    if (!existsSync(selectedTemplateRoot)) throw new Error(`SDK template not found: ${selectedTemplateRoot}`);
    const files = await readdir(selectedTemplateRoot, { withFileTypes: true });
    for (const file of files) {
        if (!file.isFile() || !file.name.endsWith('.tpl')) continue;
        const source = await readFile(join(selectedTemplateRoot, file.name), 'utf8');
        const output = Object.entries(replacements).reduce(
            (text, [token, replacement]) => text.replaceAll(token, replacement),
            source,
        );
        if (file.name === 'thumbnail.svg.tpl') {
            const thumbnailDir = resolve(root, 'public', 'images', 'cards');
            const thumbnailPath = join(thumbnailDir, `${id}.svg`);
            await mkdir(thumbnailDir, { recursive: true });
            if (existsSync(thumbnailPath)) throw new Error(`Refusing to overwrite existing thumbnail: ${thumbnailPath}`);
            await writeFile(thumbnailPath, output, 'utf8');
        } else {
            await writeFile(join(destination, basename(file.name, '.tpl')), output, 'utf8');
        }
    }
    const manifestPath = join(destination, 'game.manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.name = { ko: koreanName, en: englishName };
    manifest.category = category;
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    await syncSdkGames({ root });
    const createdFiles = (await readdir(destination)).sort().map((file) => join(destination, file));
    createdFiles.push(join(root, 'public', 'images', 'cards', `${id}.svg`));
    return { gameId: id, name: displayName, nameKo: koreanName, nameEn: englishName, category, destination, createdFiles };
}

async function main() {
    const json = process.argv.includes('--json');
    const args = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
    const [gameId, name] = args;
    if (!gameId || process.argv.includes('--help')) {
        const message = 'Usage: npm run sdk:create -- <game-id> ["Game Name"] [--json]';
        console.log(json ? JSON.stringify({ ok: false, error: { code: 'usage', message } }) : message);
        process.exitCode = gameId ? 0 : 1;
        return;
    }
    try {
        const created = await createSdkGame({ gameId, name });
        if (json) console.log(JSON.stringify({ ok: true, data: created }));
        else {
            console.log(`Created ${created.name} in ${created.destination}`);
            console.log('Manifest, starter thumbnail and generated registry were created.');
            console.log(`Next: npm run sdk:check -- games/${created.gameId}`);
        }
    } catch (error) {
        if (json) console.log(JSON.stringify({ ok: false, error: { code: 'create_failed', message: error.message } }));
        else console.error(`SDK create failed: ${error.message}`);
        process.exitCode = 1;
    }
}

if (process.argv[1] && basename(process.argv[1]) === 'create-sdk-game.mjs') await main();

