import { context } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const currentDirectory = dirname(
    fileURLToPath(import.meta.url)
);

const ctx = await context({
    entryPoints: [
        resolve(currentDirectory, 'preview.jsx')
    ],
    bundle: true,
    outdir: resolve(currentDirectory, 'preview'),
    jsx: 'automatic',
    sourcemap: true,
    define: {
        'process.env.NODE_ENV': '"development"'
    }
});

await ctx.watch();

const server = await ctx.serve({
    servedir: resolve(currentDirectory, 'preview'),
    host: '127.0.0.1',
    port: 5173
});

console.log(
    `Faculty & Course Assignment Preview: http://127.0.0.1:${server.port}`
);