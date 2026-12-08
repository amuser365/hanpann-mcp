import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSdkGame } from './check-sdk-game.mjs';
import { syncSdkGames } from './sync-sdk-games.mjs';
import { testSdkGame } from './test-sdk-game.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const FORBIDDEN_NAMES = /^(?:\.env(?:\..*)?|\.git|node_modules|dist|output|coverage|\.DS_Store)$/i;
const SECRET_NAMES = /(?:secret|token|private[-_.]?key|credentials?)/i;
const SENSITIVE_FILES = /^(?:\.npmrc|\.yarnrc|id_rsa|id_ed25519)$|\.(?:pem|key|p12|pfx)$/i;
const SECRET_CONTENT = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}|\bAIza[0-9A-Za-z_-]{20,}|SUPABASE_SERVICE_ROLE/i;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PACKAGE_BYTES = 25 * 1024 * 1024;

const LOCKED_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_RETRY_DELAYS_MS = [50, 100, 200, 400];

function sha256(buffer) { return createHash('sha256').update(buffer).digest('hex'); }
const delay = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));

// On Windows a directory cannot be renamed while any handle is open inside it.
// File watchers (for example a running Vite preview watching the project root)
// and antivirus scanners hold such handles, so retry briefly and then fall back
// to copy-and-delete, which works while the source is being watched.
export async function moveDirectory(source, destination, { renameFn = rename } = {}) {
    let lastError;
    for (const wait of [0, ...RENAME_RETRY_DELAYS_MS]) {
        if (wait) await delay(wait);
        try {
            await renameFn(source, destination);
            return { method: 'rename' };
        } catch (error) {
            if (!LOCKED_CODES.has(error?.code)) throw error;
            lastError = error;
        }
    }
    try {
        await cp(source, destination, { recursive: true, errorOnExist: true, force: false });
    } catch (error) {
        await rm(destination, { recursive: true, force: true });
        error.message = `${error.message} (copy fallback after rename failed: ${lastError.code})`;
        throw error;
    }
    let sourceRemoved = true;
    try {
        await rm(source, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
        sourceRemoved = false;
    }
    return { method: 'copy', renameError: lastError.code, sourceRemoved };
}
function portable(path) { return path.replaceAll('\\', '/'); }

function safeGameDirectory(gameId, root) {
    if (!ID_PATTERN.test(String(gameId || ''))) throw new Error('Game id must be lowercase kebab-case.');
    const gamesRoot = resolve(root, 'games');
    const directory = resolve(gamesRoot, gameId);
    const rel = relative(gamesRoot, directory);
    if (!rel || rel.startsWith('..')) throw new Error('Game path escaped the games directory.');
    return directory;
}

async function collectFiles(directory, base = directory) {
    const files = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (FORBIDDEN_NAMES.test(entry.name) || SECRET_NAMES.test(entry.name) || SENSITIVE_FILES.test(entry.name)) {
            throw new Error(`Forbidden package entry: ${portable(relative(base, join(directory, entry.name)))}`);
        }
        const path = join(directory, entry.name);
        if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not allowed: ${portable(relative(base, path))}`);
        if (entry.isDirectory()) files.push(...await collectFiles(path, base));
        else if (entry.isFile()) files.push(path);
    }
    return files.sort((a, b) => portable(relative(base, a)).localeCompare(portable(relative(base, b))));
}

async function checksumEntries(files, base) {
    let totalBytes = 0;
    const entries = [];
    for (const path of files) {
        const info = await stat(path);
        if (info.size > MAX_FILE_BYTES) throw new Error(`File exceeds 10 MiB: ${portable(relative(base, path))}`);
        totalBytes += info.size;
        if (totalBytes > MAX_PACKAGE_BYTES) throw new Error('Package exceeds the 25 MiB limit.');
        const content = await readFile(path);
        if (SECRET_CONTENT.test(content.toString('utf8'))) {
            throw new Error(`Possible credential found in: ${portable(relative(base, path))}`);
        }
        entries.push({ path: portable(relative(base, path)), bytes: info.size, sha256: sha256(content) });
    }
    return { entries, totalBytes };
}

export async function packageSdkGame(gameId, {
    root = PROJECT_ROOT,
    outputRoot = join(root, 'output', 'sdk-packages'),
    runTests = true,
} = {}) {
    const projectRoot = resolve(root);
    const gameDirectory = safeGameDirectory(gameId, projectRoot);
    if (!existsSync(gameDirectory)) throw new Error(`Game directory not found: games/${gameId}`);
    await syncSdkGames({ root: projectRoot });
    const validation = await checkSdkGame(gameId, { root: projectRoot });
    if (validation.errors.length) {
        throw new Error(`Validation failed with ${validation.errors.length} error(s): ${validation.errors[0].message}`);
    }
    const tests = runTests ? await testSdkGame(gameId, { root: projectRoot }) : null;
    if (tests && !tests.ok) throw new Error(`Tests failed for ${gameId}.`);

    const manifest = JSON.parse(await readFile(join(gameDirectory, 'game.manifest.json'), 'utf8'));
    const imageSource = join(projectRoot, 'public', ...manifest.image.split('/').filter(Boolean));
    if (!existsSync(imageSource)) throw new Error(`Manifest image not found: ${manifest.image}`);

    const output = resolve(outputRoot);
    await mkdir(output, { recursive: true });
    const tempDirectory = join(output, `.building-${gameId}-${process.pid}-${Date.now()}`);
    try {
        const payloadRoot = join(tempDirectory, 'payload');
        const packagedGame = join(payloadRoot, 'games', gameId);
        const packagedImage = join(payloadRoot, 'public', ...manifest.image.split('/').filter(Boolean));
        await mkdir(dirname(packagedGame), { recursive: true });
        await cp(gameDirectory, packagedGame, { recursive: true, dereference: false });
        await mkdir(dirname(packagedImage), { recursive: true });
        await cp(imageSource, packagedImage);

        const payloadFiles = await collectFiles(payloadRoot);
        const checksums = await checksumEntries(payloadFiles, payloadRoot);
        const contentIdentity = checksums.entries.map((entry) => `${entry.sha256}  ${entry.path}`).join('\n');
        const packageHash = sha256(contentIdentity);
        const finalDirectory = join(output, `${gameId}-${packageHash.slice(0, 12)}`);
        if (existsSync(finalDirectory)) {
            await rm(tempDirectory, { recursive: true, force: true });
            return {
                gameId,
                packageDirectory: finalDirectory,
                packageId: basename(finalDirectory),
                packageHash,
                files: checksums.entries.length,
                totalBytes: checksums.totalBytes,
                reused: true,
                moveMethod: 'reused',
                validation: { warnings: validation.warnings.length, passed: validation.passed.length },
                tests: tests?.summary || null,
            };
        }

        const metadata = {
            schemaVersion: 1,
            sdkVersion: '1.0.0',
            gameId,
            packageHash,
            createdAt: new Date().toISOString(),
            manifest,
            validation: {
                warnings: validation.warnings.map(({ code, message }) => ({ code, message })),
                passedChecks: validation.passed.map((item) => item.code),
            },
            tests: tests ? { phase: tests.phase, files: tests.testFiles, summary: tests.summary } : null,
            payload: { files: checksums.entries.length, totalBytes: checksums.totalBytes },
        };
        await writeFile(join(tempDirectory, 'hanpann-package.json'), `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
        await writeFile(join(tempDirectory, 'checksums.sha256'), `${contentIdentity}\n`, 'utf8');
        const moved = await moveDirectory(tempDirectory, finalDirectory);
        return {
            gameId,
            packageDirectory: finalDirectory,
            packageId: basename(finalDirectory),
            packageHash,
            files: checksums.entries.length,
            totalBytes: checksums.totalBytes,
            reused: false,
            // 'rename' (atomic move) or 'copy' (fallback when the build directory was locked).
            moveMethod: moved.method,
            ...(moved.method === 'copy' ? {
                moveFallback: {
                    renameError: moved.renameError,
                    buildDirectoryRemoved: moved.sourceRemoved,
                    ...(moved.sourceRemoved ? {} : { leftoverBuildDirectory: portable(relative(projectRoot, tempDirectory)) }),
                },
            } : {}),
            validation: { warnings: validation.warnings.length, passed: validation.passed.length },
            tests: tests?.summary || null,
        };
    } catch (error) {
        await rm(tempDirectory, { recursive: true, force: true });
        throw error;
    }
}

async function main() {
    const json = process.argv.includes('--json');
    const skipTests = process.argv.includes('--skip-tests');
    const gameId = String(process.argv.slice(2).find((arg) => !arg.startsWith('--')) || '').trim();
    if (!gameId || process.argv.includes('--help')) {
        const message = 'Usage: npm run sdk:package -- <game-id> [--skip-tests] [--json]';
        console.log(json ? JSON.stringify({ ok: false, error: { code: 'usage', message } }) : message);
        process.exitCode = gameId ? 0 : 1;
        return;
    }
    try {
        const result = await packageSdkGame(gameId, { runTests: !skipTests });
        if (json) console.log(JSON.stringify({ ok: true, data: result }));
        else {
            console.log(`Packaged ${gameId}: ${result.packageDirectory}`);
            console.log(`${result.files} payload file(s), ${result.totalBytes} bytes, sha256 ${result.packageHash}`);
        }
    } catch (error) {
        if (json) console.log(JSON.stringify({ ok: false, error: { code: 'package_failed', message: error.message } }));
        else console.error(`SDK package failed: ${error.message}`);
        process.exitCode = 1;
    }
}

if (process.argv[1] && basename(process.argv[1]) === 'package-sdk-game.mjs') await main();
