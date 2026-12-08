import { existsSync } from 'node:fs';
import { basename, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { syncSdkGames } from './sync-sdk-games.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const previewProcesses = new Map();
let cleanupBound = false;

export function previewUrl(gameId) {
    if (!ID_PATTERN.test(gameId || '')) {
        throw new Error('Game id must be lowercase kebab-case, for example "tap-ten".');
    }
    return `/sdk/preview.html?game=${encodeURIComponent(gameId)}`;
}

export async function prepareSdkPreview(gameId, { root = PROJECT_ROOT } = {}) {
    const url = previewUrl(gameId);
    const gameRoot = join(root, 'games', gameId);
    if (!existsSync(join(gameRoot, 'index.js'))) {
        throw new Error(`Game module not found: games/${gameId}/index.js`);
    }
    await syncSdkGames({ root });
    return { gameId, gameRoot, url };
}

function freePort() {
    return new Promise((resolvePort, reject) => {
        const server = createServer();
        server.unref();
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : null;
            server.close(() => port ? resolvePort(port) : reject(new Error('Could not reserve a preview port.')));
        });
    });
}

async function waitUntilReady(url, child, timeoutMs = 12_000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (child.exitCode !== null) throw new Error(`Preview server exited before it became ready (code ${child.exitCode}).`);
        try {
            const response = await fetch(url, { redirect: 'manual' });
            if (response.status >= 200 && response.status < 500) return;
        } catch {}
        await new Promise((resolveWait) => setTimeout(resolveWait, 150));
    }
    child.kill();
    throw new Error('Preview server did not become ready within 12 seconds.');
}

export async function startSdkPreviewServer(gameId, { root = PROJECT_ROOT, port } = {}) {
    const projectRoot = resolve(root);
    if (!cleanupBound) {
        cleanupBound = true;
        process.once('exit', stopSdkPreviewServers);
        process.once('SIGINT', () => { stopSdkPreviewServers(); process.exit(130); });
        process.once('SIGTERM', () => { stopSdkPreviewServers(); process.exit(143); });
    }
    const prepared = await prepareSdkPreview(gameId, { root: projectRoot });
    const key = `${projectRoot}:${gameId}`;
    const existing = previewProcesses.get(key);
    if (existing?.child?.exitCode === null) return { ...existing.result, reused: true };
    const viteBin = join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
    if (!existsSync(viteBin)) throw new Error('Vite is not installed in the Hanpann project. Run npm install first.');
    const selectedPort = port || await freePort();
    const child = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(selectedPort), '--strictPort'], {
        cwd: projectRoot,
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env, HANPANN_SDK_PREVIEW: '1' },
    });
    const absoluteUrl = `http://127.0.0.1:${selectedPort}${prepared.url}`;
    const result = { gameId, url: absoluteUrl, isolated: true, pid: child.pid, reused: false };
    previewProcesses.set(key, { child, result });
    child.once('exit', () => previewProcesses.delete(key));
    try {
        await waitUntilReady(absoluteUrl, child);
        return result;
    } catch (error) {
        previewProcesses.delete(key);
        throw error;
    }
}

export function stopSdkPreviewServers() {
    let stopped = 0;
    for (const { child } of previewProcesses.values()) {
        if (child.exitCode === null && child.kill()) stopped += 1;
    }
    previewProcesses.clear();
    return stopped;
}

async function main() {
    const json = process.argv.includes('--json');
    const gameId = String(process.argv.slice(2).find((arg) => !arg.startsWith('--')) || '').trim();
    if (!gameId) {
        throw new Error('Usage: npm run sdk:preview -- <game-id>');
    }

    const { url } = await prepareSdkPreview(gameId);
    if (json) {
        console.log(JSON.stringify({ ok: true, data: { gameId, url, isolated: true } }));
        return;
    }
    const viteBin = join(PROJECT_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    if (!existsSync(viteBin)) {
        throw new Error('Vite is not installed. Run npm install first.');
    }

    console.log(`Starting isolated Hanpann SDK preview for "${gameId}".`);
    console.log(`Preview URL: http://localhost:5173${url}`);
    const child = spawn(process.execPath, [viteBin, '--open', url], {
        cwd: PROJECT_ROOT,
        stdio: 'inherit',
        env: { ...process.env, HANPANN_SDK_PREVIEW: '1' },
    });
    child.on('exit', (code, signal) => {
        if (signal) process.kill(process.pid, signal);
        else process.exitCode = code ?? 0;
    });
}

if (process.argv[1] && basename(process.argv[1]) === 'preview-sdk-game.mjs') {
    main().catch((error) => {
        if (process.argv.includes('--json')) console.log(JSON.stringify({ ok: false, error: { code: 'preview_failed', message: error.message } }));
        else console.error(`SDK preview failed: ${error.message}`);
        process.exitCode = 1;
    });
}
