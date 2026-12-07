import Papa from 'papaparse';

import {
    BlobReader,
    ZipReader
} from '@zip.js/zip.js';

import {
    previewApi as baseApi
} from './mockAssignmentApi.js';

import {
    normaliseOverview,
    validateOverview
} from '../utils/courseOverview.js';


// ==================================================
// PREVIEW LIMITS
// ==================================================

const MB = 1024 * 1024;

const LIMITS = {
    csvSize: 1 * MB,
    zipSize: 50 * MB,
    imageSize: 5 * MB,
    extractedSize: 100 * MB,
    maxRows: 200,
    maxImages: 200,
    maxImagePixels: 16000000
};


// ==================================================
// GENERAL HELPERS
// ==================================================

function normaliseName(value) {
    return String(value || '')
        .trim()
        .toLowerCase();
}

function courseKey(categoryid, fullname) {
    return `${categoryid}:${normaliseName(fullname)}`;
}

function imageFilename(fullname) {
    return `${fullname}.png`.normalize('NFC');
}

function flattenCourses(nodes) {
    return nodes.flatMap(node => [
        ...(node.courses || []),
        ...flattenCourses(node.children || [])
    ]);
}

function publicRow(record) {
    const { file, ...row } = record;
    return row;
}


// ==================================================
// CATEGORY REFERENCE
// ==================================================

async function getCategoryReference() {

    const academic = await baseApi('academic');

    const categories = [];

    for (const year of academic.years) {

        for (const semester of year.semesters) {

            const result = await baseApi('categories', {
                yearid: year.id,
                semesterid: semester.id
            });

            for (const category of result.categories) {

                categories.push({

                    categoryid: Number(category.id),

                    yearid: Number(year.id),

                    semesterid: Number(semester.id),

                    yearname: year.name,
                    cataloguewritable: year.cataloguewritable,

                    semestername: semester.name,

                    path: `${year.name} / ${category.path}`

                });
            }
        }
    }

    return categories;
}


// ==================================================
// EXISTING CATALOGUE COURSE REFERENCES
// ==================================================

async function getExistingCourseKeys() {

    const academic = await baseApi('academic');

    const keys = new Set();

    for (const year of academic.years) {

        for (const semester of year.semesters) {

            const result = await baseApi('catalogue', {

                yearid: year.id,

                semesterid: semester.id,

                includearchived: true

            });

            for (const course of flattenCourses(result.nodes)) {

                keys.add(
                    courseKey(
                        course.categoryid,
                        course.fullname
                    )
                );
            }
        }
    }

    return keys;
}


// ==================================================
// FILE VALIDATION
// ==================================================

function validateUpload(file, extension, maxSize) {

    if (!(file instanceof File)) {
        throw new Error(`Select a ${extension} file.`);
    }

    if (!file.name.toLowerCase().endsWith(extension)) {
        throw new Error(
            `Only ${extension} files are accepted.`
        );
    }

    if (!file.size) {
        throw new Error(`${file.name} is empty.`);
    }

    if (file.size > maxSize) {
        throw new Error(
            `${file.name} exceeds the ${maxSize / MB} MB limit.`
        );
    }
}


// ==================================================
// READ CSV
// Required columns:
// categoryid, fullname, overview
// ==================================================

async function readCsv(file) {

    validateUpload(file, '.csv', LIMITS.csvSize);

    let text;

    try {

        const decoder = new TextDecoder(
            'utf-8',
            { fatal: true }
        );

        text = decoder.decode(
            await file.arrayBuffer()
        );

    } catch {

        throw new Error(
            'The CSV must use UTF-8 encoding.'
        );
    }


    // Papa Parse supports quoted fields, commas
    // and multiline course overviews.

    const parsed = Papa.parse(
        text.replace(/^\uFEFF/, ''),
        {
            header: false,
            delimiter: ',',
            skipEmptyLines: 'greedy'
        }
    );

    if (parsed.errors.length) {
        throw new Error(
            `CSV parsing error: ${parsed.errors[0].message}`
        );
    }

    const [header, ...rows] = parsed.data;

    if (!header) {
        throw new Error(
            'The CSV does not contain a header.'
        );
    }

    const fields = header.map(
        value => String(value).trim().toLowerCase()
    );

    const requiredFields = [
        'categoryid',
        'fullname',
        'overview'
    ];

    if (
        fields.length !== requiredFields.length

        || !requiredFields.every(
            field => fields.includes(field)
        )
    ) {

        throw new Error(
            'CSV headers must be categoryid,fullname,overview.'
        );
    }

    if (!rows.length) {
        throw new Error(
            'The CSV contains no course records.'
        );
    }

    if (rows.length > LIMITS.maxRows) {
        throw new Error(
            `A maximum of ${LIMITS.maxRows} course records `
            + 'is allowed per batch in the preview.'
        );
    }

    const categoryColumn = fields.indexOf('categoryid');

    const fullnameColumn = fields.indexOf('fullname');

    const overviewColumn = fields.indexOf('overview');

    return rows.map((row, index) => ({

        row: index + 1,

        categoryid: String(
            row[categoryColumn] ?? ''
        ).trim(),

        fullname: String(
            row[fullnameColumn] ?? ''
        ).trim(),

        overview: normaliseOverview(
            row[overviewColumn]
        ),

        malformed: row.length !== fields.length

    }));
}


// ==================================================
// PNG IMAGE VALIDATION
// ==================================================

async function validatePng(file) {

    if (!file.size || file.size > LIMITS.imageSize) {

        throw new Error(
            'Image is empty or exceeds 5 MB.'
        );
    }

    const bytes = new Uint8Array(
        await file.slice(0, 24).arrayBuffer()
    );

    const signature = [
        137, 80, 78, 71, 13, 10, 26, 10
    ];

    if (
        bytes.length < 24

        || !signature.every(
            (value, index) => bytes[index] === value
        )
    ) {

        throw new Error(
            'Invalid PNG file signature.'
        );
    }

    const view = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength
    );

    const chunkType = String.fromCharCode(
        ...bytes.slice(12, 16)
    );

    if (
        view.getUint32(8) !== 13
        || chunkType !== 'IHDR'
    ) {
        throw new Error(
            'Invalid PNG image header.'
        );
    }

    const width = view.getUint32(16);

    const height = view.getUint32(20);

    if (
        !width
        || !height
        || width > 8192
        || height > 8192
        || width * height > LIMITS.maxImagePixels
    ) {

        throw new Error(
            'Image dimensions exceed the preview limit.'
        );
    }

    try {

        const bitmap = await createImageBitmap(file);

        bitmap.close();

    } catch {

        throw new Error(
            'The PNG image is corrupted or cannot be decoded.'
        );
    }
}


// ==================================================
// SAFE IMAGE FILENAMES
// ==================================================

function isSafeFilename(name) {

    return Boolean(name)

        && !/[<>:"/\\|?*\u0000-\u001F\u007F]/.test(name)

        && !name.startsWith('.')

        && !/[. ]$/.test(name);
}


// ==================================================
// ZIP EXTRACTION AND VALIDATION
// ==================================================

async function readZipImages(file) {

    validateUpload(file, '.zip', LIMITS.zipSize);

    const reader = new ZipReader(
        new BlobReader(file)
    );

    try {

        const entries = await reader.getEntries();

        if (!entries.length) {
            throw new Error('The ZIP file is empty.');
        }

        if (entries.length > LIMITS.maxImages) {

            throw new Error(
                `The ZIP may contain a maximum of `
                + `${LIMITS.maxImages} images.`
            );
        }

        const names = new Set();

        let declaredTotal = 0;


        // Check archive metadata.

        for (const entry of entries) {

            const name = entry.filename;

            if (
                entry.directory
                || !isSafeFilename(name)
            ) {

                throw new Error(
                    `Unsafe or nested ZIP entry: ${name}. `
                    + 'Place all PNG images directly inside the ZIP.'
                );
            }

            if (!name.toLowerCase().endsWith('.png')) {

                throw new Error(
                    `Unexpected file in ZIP: ${name}. `
                    + 'Only PNG images are allowed.'
                );
            }

            if (entry.encrypted) {

                throw new Error(
                    'Encrypted ZIP files are not supported.'
                );
            }

            const key = name.normalize('NFC').toLowerCase();

            if (names.has(key)) {

                throw new Error(
                    `Duplicate image filename: ${name}`
                );
            }

            names.add(key);

            const size = Number(entry.uncompressedSize);

            if (
                !Number.isSafeInteger(size)
                || size < 0
            ) {

                throw new Error(
                    `Invalid file size in ZIP: ${name}`
                );
            }

            if (size > LIMITS.imageSize) {

                throw new Error(
                    `${name} exceeds the 5 MB image limit.`
                );
            }

            declaredTotal += size;

            if (declaredTotal > LIMITS.extractedSize) {

                throw new Error(
                    'The ZIP exceeds the 100 MB extracted size limit.'
                );
            }
        }


        // Extract and validate the images.

        const images = new Map();

        let extractedTotal = 0;

        for (const entry of entries) {

            const chunks = [];

            let imageSize = 0;

            const writer = new WritableStream({

                write(chunk) {

                    imageSize += chunk.byteLength;

                    extractedTotal += chunk.byteLength;

                    if (

                        imageSize > LIMITS.imageSize

                        || extractedTotal > LIMITS.extractedSize

                    ) {

                        throw new Error(
                            'ZIP extraction size limit exceeded.'
                        );
                    }

                    chunks.push(chunk.slice());
                }

            });

            try {

                await entry.getData(writer, {

                    checkSignature: true,

                    useWebWorkers: false

                });

            } catch (err) {

                throw new Error(
                    `Unable to extract ${entry.filename}: `
                    + err.message
                );
            }

            if (
                imageSize !== Number(entry.uncompressedSize)
            ) {

                throw new Error(
                    `ZIP size mismatch: ${entry.filename}`
                );
            }

            const image = new File(

                chunks,

                entry.filename,

                { type: 'image/png' }

            );

            let imageError = '';

            try {

                await validatePng(image);

            } catch (err) {

                imageError = err.message;
            }

            images.set(

                entry.filename.normalize('NFC'),

                {
                    file: image,
                    error: imageError
                }

            );
        }

        return images;

    } finally {

        await reader.close();
    }
}


// ==================================================
// BIDIRECTIONAL IMAGE MATCHING
// ==================================================

function checkImageMatching(csvRows, images) {

    const expectedImages = new Set(

        csvRows

            .filter(row => row.fullname.trim() !== '')

            .map(row => imageFilename(row.fullname))

    );

    const zipImages = [...images.keys()];


    // Required by CSV but missing from ZIP.

    const missingImages = [...expectedImages].filter(

        name => !images.has(name)

    );


    // Present in ZIP but not listed in CSV.

    const unusedImages = zipImages.filter(

        name => !expectedImages.has(name)

    );


    // Matching filenames.

    const matchedImages = [...expectedImages].filter(

        name => images.has(name)

    );


    // Valid matching PNG files.

    const validImages = matchedImages.filter(

        name => !images.get(name).error

    );


    // Invalid images, including unused images.

    const invalidImages = [...images.entries()]

        .filter(([, image]) => Boolean(image.error))

        .map(([name, image]) => ({

            name,

            message: image.error,

            required: expectedImages.has(name)

        }));


    const emptyNames = csvRows.filter(

        row => !row.fullname.trim()

    ).length;


    return {

        csvrecords: csvRows.length,

        expectedimages: expectedImages.size,

        zipimages: images.size,

        matched: matchedImages.length,

        valid: validImages.length,

        missing: missingImages.length,

        unused: unusedImages.length,

        invalid: invalidImages.length,

        emptynames: emptyNames,

        missingimages: missingImages,

        unusedimages: unusedImages,

        invalidimages: invalidImages,

        perfectmatch:

            expectedImages.size > 0

            && emptyNames === 0

            && missingImages.length === 0

            && unusedImages.length === 0

            && invalidImages.length === 0

    };
}


// ==================================================
// VALIDATE COMPLETE BULK IMPORT
// ==================================================

async function prepareImport(csv, zip) {

    const csvRows = await readCsv(csv);

    const images = await readZipImages(zip);

    const [categories, existingKeys] =
        await Promise.all([

            getCategoryReference(),

            getExistingCourseKeys()

        ]);

    const categoryMap = new Map(

        categories.map(category => [

            category.categoryid,

            category

        ])

    );


    // Count repeated course-category combinations.

    const occurrences = new Map();

    for (const row of csvRows) {

        const key = courseKey(
            Number(row.categoryid),
            row.fullname
        );

        occurrences.set(
            key,
            (occurrences.get(key) || 0) + 1
        );
    }


    const records = [];


    for (const row of csvRows) {

        const categoryid = Number(row.categoryid);

        const category = categoryMap.get(categoryid);

        const filename = imageFilename(row.fullname);

        const matchedImage = images.get(filename);


        // Validate the course overview independently
        // so that overview errors are always displayed.

        let overviewError = '';

        try {

            validateOverview(row.overview);

        } catch (error) {

            overviewError = error.message;
        }


        const record = {

            row: row.row,

            categoryid: row.categoryid,

            categorypath: category?.path || '',

            yearid: category?.yearid || null,

            semesterid: category?.semesterid || null,

            fullname: row.fullname,

            overview: row.overview,

            overviewstatus: overviewError
                ? 'Invalid'
                : 'Valid',

            overviewerror: overviewError,

            imagename: filename,

            imagestatus: !matchedImage

                ? 'Missing'

                : matchedImage.error

                    ? 'Invalid'

                    : 'Found',

            status: 'ready',

            message: 'Ready to import',

            file: matchedImage?.file || null

        };

        const key = courseKey(
            categoryid,
            row.fullname
        );

        if (row.malformed) {

            record.status = 'invalid';

            record.message =
                'Incorrect number of CSV columns.';

        } else if (

            !/^[1-9]\d*$/.test(row.categoryid)

            || !Number.isSafeInteger(categoryid)

            || !category

        ) {

            record.status = 'invalid';

            record.message =
                'Invalid or unavailable LearningPlex category ID.';

        } else if (!category.cataloguewritable) {
            record.status = 'invalid';
            record.message = 'This academic year is read-only. Bulk import is not permitted.';
        } else if (

            !row.fullname

            || row.fullname.length > 254

        ) {

            record.status = 'invalid';

            record.message =
                'Course full name must contain 1–254 characters.';

        } else if (!isSafeFilename(filename)) {

            record.status = 'invalid';

            record.message =
                'Course name cannot be used as a PNG filename.';

        } else if (overviewError) {

            // NEW: Invalid or missing overview.

            record.status = 'invalid';

            record.message = overviewError;

        } else if (existingKeys.has(key)) {

            record.status = 'duplicate';

            record.message =
                'Course already exists in this category, '
                + 'including archived courses.';

        } else if (occurrences.get(key) > 1) {

            record.status = 'duplicate';

            record.message =
                'Repeated course and category in the CSV.';

        } else if (!matchedImage) {

            record.status = 'invalid';

            record.message =
                `Missing image: ${filename}`;

        } else if (matchedImage.error) {

            record.status = 'invalid';

            record.message =
                matchedImage.error;
        }

        records.push(record);
    }


    // Independent course-image matching report.

    const imagecheck = checkImageMatching(
        csvRows,
        images
    );

    const warnings = imagecheck.unusedimages.map(

        name => `Unused image: ${name}`

    );

    for (const image of imagecheck.invalidimages) {

        if (!image.required) {

            warnings.push(
                `Invalid unused image: ${image.name} — `
                + image.message
            );
        }
    }

    return {

        records,

        warnings,

        imagecheck

    };
}


// ==================================================
// VALIDATION SUMMARY
// ==================================================

function validationSummary(records) {

    return {

        total: records.length,

        ready: records.filter(
            row => row.status === 'ready'
        ).length,

        duplicate: records.filter(
            row => row.status === 'duplicate'
        ).length,

        invalid: records.filter(
            row => row.status === 'invalid'
        ).length,

        invalidoverviews: records.filter(
            row => row.overviewstatus === 'Invalid'
        ).length

    };
}


// ==================================================
// IMPORT APPROVED COURSES
// ==================================================

async function importCourses(params) {

    // Revalidate before importing.

    const {
        records,
        warnings,
        imagecheck
    } = await prepareImport(
        params.csv,
        params.zip
    );

    const approvedRows = new Set(
        (params.rowids || []).map(Number)
    );

    if (!approvedRows.size) {

        throw new Error(
            'No records have been approved for import.'
        );
    }

    const result = [];

    for (const record of records) {

        const row = publicRow(record);

        if (

            record.status !== 'ready'

            || !approvedRows.has(record.row)

        ) {

            result.push({

                ...row,

                status: 'skipped',

                message: record.status === 'ready'

                    ? 'Not approved in the validation preview.'

                    : record.message

            });

            continue;
        }

        try {

            // Create the course catalogue entry, including overview.

            const response = await baseApi(

                'savecatalogue',

                {

                    id: 0,

                    yearid: record.yearid,

                    semesterid: record.semesterid,

                    categoryid: Number(record.categoryid),

                    fullname: record.fullname,

                    overview: record.overview,

                    image: record.file

                }

            );

            result.push({

                ...row,

                status: 'imported',

                catalogueid: response.course.id,

                message:
                    'Course catalogue entry created successfully.'

            });

        } catch (err) {

            result.push({

                ...row,

                status: 'failed',

                message: err.message

            });
        }
    }

    return {

        rows: result,

        warnings,

        imagecheck,

        summary: {

            total: result.length,

            imported: result.filter(
                row => row.status === 'imported'
            ).length,

            skipped: result.filter(
                row => row.status === 'skipped'
            ).length,

            failed: result.filter(
                row => row.status === 'failed'
            ).length

        }

    };
}


// ==================================================
// EXTENDED PREVIEW API
// ==================================================

export async function previewApi(action, params = {}) {

    switch (action) {

        case 'bulkcategories':

            return {

                categories: await getCategoryReference()

            };


        case 'bulkvalidate': {

            const {
                records,
                warnings,
                imagecheck
            } = await prepareImport(
                params.csv,
                params.zip
            );

            return {

                rows: records.map(publicRow),

                warnings,

                imagecheck,

                summary: validationSummary(records)

            };
        }


        case 'bulkimport':

            return importCourses(params);


        default:

            return baseApi(action, params);
    }
}
