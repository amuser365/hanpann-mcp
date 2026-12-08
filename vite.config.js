import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));

// Build and package output is never served by the preview, and watching it
// keeps open handles on Windows that block `hanpann_package` from renaming its
// temporary build directory (EPERM). Only top-level generated folders are
// ignored; sdk/templates stays watched.
const GENERATED_DIRECTORIES = ['output', 'dist', 'templates'];

function isGenerated(path) {
    const rel = relative(root, resolve(path));
    if (!rel || rel.startsWith('..')) return false;
    const first = rel.split(sep)[0];
    return GENERATED_DIRECTORIES.includes(first);
}

export default defineConfig({
    server: {
        watch: {
            ignored: [isGenerated],
        },
    },
});
