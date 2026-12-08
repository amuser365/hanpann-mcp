import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
// Generated directories are always constrained to this public repository.
for (const name of ['dist', 'templates']) await rm(join(root, name), { recursive: true, force: true });
await mkdir(join(root, 'dist'), { recursive: true });
await build({
    entryPoints: [join(root, 'src', 'entry.js')],
    outfile: join(root, 'dist', 'index.js'),
    bundle: true, platform: 'node', format: 'esm', target: 'node22',
    sourcemap: false, minify: false, banner: { js: '#!/usr/bin/env node' },
    external: ['@modelcontextprotocol/server', '@modelcontextprotocol/server/stdio', 'zod/v4'],
});
await cp(join(root, 'sdk', 'templates'), join(root, 'templates'), { recursive: true });
console.log('Built the public Hanpann Creator MCP package.');
