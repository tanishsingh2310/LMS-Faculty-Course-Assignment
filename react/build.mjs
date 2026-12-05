import { build } from 'esbuild';

import {
    mkdir,
    writeFile
} from 'node:fs/promises';

import {
    dirname,
    resolve,
    relative
} from 'node:path';

import { fileURLToPath } from 'node:url';


const currentDirectory = dirname(
    fileURLToPath(import.meta.url)
);

const outputDirectory = resolve(
    currentDirectory,
    '../build/ui'
);

await mkdir(outputDirectory, {
    recursive: true
});


// ==================================================
// BUILD PRODUCTION FRONTEND
// ==================================================

const result = await build({

    absWorkingDir: currentDirectory,

    entryPoints: {
        app: 'production.jsx'
    },

    outdir: outputDirectory,

    entryNames: 'assets/[name]-[hash]',

    bundle: true,

    minify: true,

    sourcemap: false,

    splitting: false,

    platform: 'browser',

    format: 'esm',

    target: 'es2022',

    jsx: 'automatic',

    metafile: true,

    legalComments: 'eof',

    define: {
        'process.env.NODE_ENV': '"production"'
    },

    logLevel: 'info'
});


// ==================================================
// PREVENT DEVELOPMENT CODE FROM ENTERING MOODLE
// ==================================================

const inputs = Object.keys(
    result.metafile.inputs
).map(path => path.replace(/\\/g, '/'));

const forbidden = inputs.filter(path =>

    /(^|\/)data\/mock[^/]*\.js$/i.test(path)

    || /(^|\/)node_modules\/bootstrap\//i.test(path)

    || /(^|\/)node_modules\/papaparse\//i.test(path)

    || /(^|\/)node_modules\/@zip\.js\/zip\.js\//i.test(path)

);

if (forbidden.length) {

    throw new Error(
        'Development dependencies included in the production build:\n'
        + forbidden.join('\n')
    );
}


// ==================================================
// GENERATE ASSET MANIFEST
// ==================================================

const expectedEntry = resolve(
    currentDirectory,
    'production.jsx'
);

const entry = Object.entries(
    result.metafile.outputs
).find(([filename, metadata]) =>

    filename.endsWith('.js')

    && metadata.entryPoint

    && resolve(
        currentDirectory,
        metadata.entryPoint
    ) === expectedEntry

);

if (!entry) {

    throw new Error(
        'Unable to locate compiled production entry.'
    );
}

const [javascriptPath, metadata] = entry;

function relativeAsset(path) {

    return relative(
        outputDirectory,
        resolve(currentDirectory, path)
    ).replace(/\\/g, '/');
}

const manifest = {

    'production.jsx': {

        file: relativeAsset(javascriptPath),

        css: metadata.cssBundle

            ? [relativeAsset(metadata.cssBundle)]

            : []
    }
};

const manifestPath = resolve(
    outputDirectory,
    'manifest.json'
);

await writeFile(

    manifestPath,

    JSON.stringify(manifest, null, 4),

    'utf8'
);

console.log('');

console.log(
    'Faculty & Course Assignment production build completed.'
);

console.log(
    'JavaScript:',
    manifest['production.jsx'].file
);

console.log(
    'CSS:',
    manifest['production.jsx'].css.join(', ')
);

console.log(
    'Manifest:',
    manifestPath
);

console.log(
    'Mock data and standalone Bootstrap excluded.'
);