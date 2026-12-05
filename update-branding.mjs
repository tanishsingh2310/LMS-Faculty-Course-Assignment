import {
    readdir,
    readFile,
    writeFile
} from 'node:fs/promises';

import {
    dirname,
    join,
    relative
} from 'node:path';

import { fileURLToPath } from 'node:url';


// ==================================================
// PROJECT CONFIGURATION
// ==================================================

const root = dirname(
    fileURLToPath(import.meta.url)
);

const sourceRoots = [
    'classes',
    'db',
    'lang',
    'react'
];

const rootFiles = [
    'ajax.php',
    'image.php',
    'settings.php',
    'version.php',
    'styles.css'
];

const skippedDirs = new Set([
    'node_modules',
    'build',
    '.git',
    '.vscode',
    'preview'
]);

const extensions =
    /\.(php|jsx|js|mjs|css|html)$/i;


// ==================================================
// BRANDING REPLACEMENTS
// ==================================================

const replacements = [

    [
        /Faculty\s*&\s*Course Management/gi,
        'Faculty & Course Assignment'
    ],

    [
        /\bFaculty Management\b/gi,
        'Faculty & Course Assignment'
    ],

    [
        /\bMoodle\b/g,
        'LearningPlex'
    ],

    [
        /\bmoodle-category-reference\.csv\b/g,
        'learningplex-category-reference.csv'
    ],

    [
        /(?<![\w-])course-import-template\.csv\b/g,
        'learningplex-course-import-template.csv'
    ],

    [
        /(?<![\w-])course-validation-report\.csv\b/g,
        'learningplex-course-validation-report.csv'
    ],

    [
        /(?<![\w-])course-image-matching-report\.csv\b/g,
        'learningplex-course-image-matching-report.csv'
    ],

    [
        /(?<![\w-])course-import-results\.csv\b/g,
        'learningplex-course-import-results.csv'
    ],

    [
        /\bDownload Category Reference\b/g,
        'Download LearningPlex Category Reference'
    ]

];


// ==================================================
// COLLECT SOURCE FILES
// ==================================================

async function collect(directory) {

    const files = [];

    const entries = await readdir(
        directory,
        {
            withFileTypes: true
        }
    );

    for (const item of entries) {

        const path = join(
            directory,
            item.name
        );

        if (
            item.isDirectory()
            && !skippedDirs.has(item.name)
        ) {

            files.push(
                ...await collect(path)
            );

        } else if (
            item.isFile()
            && extensions.test(item.name)
        ) {

            files.push(path);

        }
    }

    return files;
}


// ==================================================
// IDENTIFY ALL PROJECT SOURCE FILES
// ==================================================

const files = rootFiles.map(
    name => join(root, name)
);

for (const directory of sourceRoots) {

    files.push(

        ...await collect(
            join(root, directory)
        )

    );
}


// Include the standalone preview browser title,
// but exclude generated preview bundles.

files.push(

    join(
        root,
        'react',
        'preview',
        'index.html'
    )

);


// ==================================================
// PREPARE BRANDING UPDATES
// ==================================================

const updates = [];

for (const path of files) {

    const original = await readFile(
        path,
        'utf8'
    );

    let updated = original;

    for (
        const [pattern, replacement]
        of replacements
    ) {

        updated = updated.replace(
            pattern,
            replacement
        );

    }

    if (updated !== original) {

        updates.push({

            path,

            updated

        });

    }
}


// ==================================================
// APPLY BRANDING UPDATES
// ==================================================

for (const { path, updated } of updates) {

    await writeFile(

        path,

        updated,

        'utf8'

    );

    console.log(

        'Updated:',

        relative(root, path)

    );

}


// ==================================================
// COMPLETION REPORT
// ==================================================

console.log('');

console.log(

    `Branding updated in ${updates.length} source files.`

);

console.log(

    'Run npm run build inside react before deployment.'

);