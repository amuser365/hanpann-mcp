import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSdkGame } from './check-sdk-game.mjs';
import { syncSdkGames } from './sync-sdk-games.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const OUTPUT_LIMIT = 20_000;

function safeGameDirectory(gameId, root) {
    if (!ID_PATTERN.test(String(gameId || ''))) {
        throw new Error('Game id must be lowercase kebab-case, for example "tap-ten".');
    }
    const gamesRoot = resolve(root, 'games');
    const directory = resolve(gamesRoot, gameId);
    const rel = relative(gamesRoot, directory);
    if (!rel || rel.startsWith('..')) throw new Error('Game path escaped the games directory.');
    return directory;
}

async function testFilesUnder(directory) {
    const result = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) result.push(...await testFilesUnder(path));
        else if (/\.test\.(?:m?js)$/.test(entry.name)) result.push(path);
    }
    return result.sort();
}

function parseNodeTestSummary(output) {
    const value = (label) => {
        const matches = [...output.matchAll(new RegExp(`# ${label} (\\d+)`, 'g'))];
        return Number(matches.at(-1)?.[1] || 0);
    };
    return {
        tests: value('tests'),
        passed: value('pass'),
        failed: value('fail'),
        skipped: value('skipped'),
        cancelled: value('cancelled'),
        durationMs: Number([...output.matchAll(/# duration_ms ([\d.]+)/g)].at(-1)?.[1] || 0),
    };
}

function run(command, args, { cwd, timeoutMs }) {
    return new Promise((resolveRun, reject) => {
        const env = { ...process.env };
        // The parent can itself be running under node:test. A nested SDK test must be a fresh run,
        // not a recursive child of the parent test harness.
        delete env.NODE_TEST_CONTEXT;
        const child = spawn(command, args, { cwd, env, shell: false, windowsHide: true });
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const append = (current, chunk) => `${current}${chunk}`.slice(-OUTPUT_LIMIT);
        child.stdout.on('data', (chunk) => { stdout = append(stdout, chunk); });
        child.stderr.on('data', (chunk) => { stderr = append(stderr, chunk); });
        child.on('error', reject);
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill();
        }, timeoutMs);
        child.on('close', (code, signal) => {
            clearTimeout(timer);
            resolveRun({ exitCode: code, signal, timedOut, stdout, stderr });
        });
    });
}

export async function testSdkGame(gameId, {
    root = PROJECT_ROOT,
    includePlatformTests = false,
    timeoutMs = includePlatformTests ? 120_000 : 30_000,
} = {}) {
    const projectRoot = resolve(root);
    const directory = safeGameDirectory(gameId, projectRoot);
    if (!existsSync(directory)) throw new Error(`Game directory not found: games/${gameId}`);

    await syncSdkGames({ root: projectRoot });
    const validation = await checkSdkGame(gameId, { root: projectRoot });
    if (validation.errors.length) {
        return {
            gameId,
            ok: false,
            phase: 'validation',
            validation: { errors: validation.errors, warnings: validation.warnings },
            testFiles: [],
            summary: { tests: 0, passed: 0, failed: 0, skipped: 0, cancelled: 0, durationMs: 0 },
            exitCode: null,
            timedOut: false,
            output: '',
        };
    }

    const testFiles = await testFilesUnder(directory);
    if (!testFiles.length) throw new Error(`No test files found under games/${gameId}.`);
    const relativeTests = testFiles.map((path) => relative(projectRoot, path).replaceAll('\\', '/'));
    const command = includePlatformTests
        ? (process.platform === 'win32' ? 'npm.cmd' : 'npm')
        : process.execPath;
    const args = includePlatformTests ? ['test'] : ['--test', ...testFiles];
    const executed = await run(command, args, { cwd: projectRoot, timeoutMs });
    const output = `${executed.stdout}${executed.stderr ? `\n${executed.stderr}` : ''}`.trim();
    const summary = parseNodeTestSummary(output);
    return {
        gameId,
        ok: executed.exitCode === 0 && !executed.timedOut,
        phase: includePlatformTests ? 'platform' : 'game',
        validation: { errors: [], warnings: validation.warnings },
        testFiles: relativeTests,
        summary,
        exitCode: executed.exitCode,
        signal: executed.signal,
        timedOut: executed.timedOut,
        output,
    };
}

async function main() {
    const json = process.argv.includes('--json');
    const includePlatformTests = process.argv.includes('--platform');
    const gameId = String(process.argv.slice(2).find((arg) => !arg.startsWith('--')) || '').trim();
    if (!gameId || process.argv.includes('--help')) {
        const message = 'Usage: npm run sdk:test -- <game-id> [--platform] [--json]';
        console.log(json ? JSON.stringify({ ok: false, error: { code: 'usage', message } }) : message);
        process.exitCode = gameId ? 0 : 1;
        return;
    }
    try {
        const report = await testSdkGame(gameId, { includePlatformTests });
        if (json) console.log(JSON.stringify({ ok: report.ok, data: report }));
        else {
            console.log(`Hanpann SDK test: games/${gameId}`);
            console.log(`Result: ${report.summary.passed} passed, ${report.summary.failed} failed (${report.phase}).`);
            if (!report.ok && report.output) console.log(report.output);
        }
        if (!report.ok) process.exitCode = 1;
    } catch (error) {
        if (json) console.log(JSON.stringify({ ok: false, error: { code: 'test_failed', message: error.message } }));
        else console.error(`SDK test failed: ${error.message}`);
        process.exitCode = 1;
    }
}

if (process.argv[1] && basename(process.argv[1]) === 'test-sdk-game.mjs') await main();
