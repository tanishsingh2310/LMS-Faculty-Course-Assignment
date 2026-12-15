import {
    previewApi as baseApi
} from './mockStaffListApi.js';


const flatten = nodes => nodes.flatMap(n => [

    ...(n.courses || []),

    ...flatten(n.children || [])

]);


const nameKey = name =>

    String(name)

        .trim()

        .normalize('NFC')

        .toLowerCase();


// ==================================================
// CATEGORY PATH MATCHING
// ==================================================

function relativePath(category, categories, root) {

    const names = [];

    let current = category;

    const seen = new Set();

    while (current && Number(current.id) !== root) {

        if (seen.has(current.id)) {

            return null;
        }

        seen.add(current.id);

        names.unshift(
            String(current.name).trim()
        );

        current = categories.find(

            c => Number(c.id) === Number(current.parent)

        );
    }

    return current ? names : null;
}


// ==================================================
// VALIDATE SOURCE AND DESTINATION
// ==================================================

async function context(p) {

    const sy = Number(p.sourceyear);

    const ss = Number(p.sourcesemester);

    const ty = Number(p.targetyear);

    const ts = Number(p.targetsemester);


    const academic = await baseApi('academic');


    const source = academic.years.find(

        y => y.id === sy

            && y.validyear

            && y.status !== 'unavailable'

    );


    const target = academic.years.find(

        y => y.id === ty

            && y.validyear

            && y.cataloguewritable

    );


    if (

        !source?.semesters.some(s => s.id === ss)

        || !target?.semesters.some(s => s.id === ts)

        || ss === ts

    ) {

        throw Error(

            'Choose different valid semesters '
            + 'and a writable destination.'

        );
    }


    const [sc, tc, st, tt] = await Promise.all([

        baseApi('categories', {

            yearid: sy,

            semesterid: ss

        }),

        baseApi('categories', {

            yearid: ty,

            semesterid: ts

        }),

        baseApi('catalogue', {

            yearid: sy,

            semesterid: ss,

            includearchived: false

        }),

        baseApi('catalogue', {

            yearid: ty,

            semesterid: ts,

            includearchived: true

        })

    ]);


    return {

        source,

        target,

        ss,

        ts,

        ty,

        sourceCategories: sc.categories,

        targets: tc.categories,

        courses: flatten(st.nodes).filter(c => c.active),

        existing: flatten(tt.nodes)

    };
}


// ==================================================
// INSPECT SOURCE COURSE
// ==================================================

function inspect(c, categoryid, ctx) {

    const category = ctx.targets.find(

        x => Number(x.id) === Number(categoryid)

    );


    const source = ctx.sourceCategories.find(

        x => Number(x.id) === Number(c.categoryid)

    );


    const row = {

        sourceid: Number(c.id),

        fullname: c.fullname,

        sourcepath:
            `${ctx.source.name} / ${source?.path || c.categorypath}`,

        targetcategory:
            Number(categoryid) || 0,

        targetpath: category

            ? `${ctx.target.name} / ${category.path}`

            : '',

        targetid: 0,

        status: 'blocked',

        message: 'Select an existing destination category.',

        fingerprint: ''

    };


    if (!category) {

        return row;
    }


    const duplicate = ctx.existing.find(

        x => Number(x.categoryid) === row.targetcategory

            && nameKey(x.fullname) === nameKey(c.fullname)

    );


    if (duplicate) {

        return {

            ...row,

            status: 'existing',

            targetid: Number(duplicate.id),

            message: 'Destination already exists. No changes.'

        };
    }


    if (!c.imageurl || !String(c.overview || '').trim()) {

        return {

            ...row,

            message: 'The source overview or PNG is missing.'

        };
    }


    return {

        ...row,

        status: 'ready',

        message: 'Ready to copy catalogue metadata and image.',

        fingerprint: JSON.stringify([

            c.id,

            c.categoryid,

            c.fullname,

            c.overview,

            c.imageurl,

            row.targetcategory,

            row.sourcepath,

            row.targetpath

        ])

    };
}


// ==================================================
// AUTOMATIC CATEGORY MAPPING
// ==================================================

function automatic(c, ctx) {

    const source = ctx.sourceCategories.find(

        x => Number(x.id) === Number(c.categoryid)

    );


    const path = relativePath(

        source,

        ctx.sourceCategories,

        ctx.ss

    );


    if (!path) {

        return 0;
    }


    const matches = ctx.targets.filter(

        x => JSON.stringify(

            relativePath(

                x,

                ctx.targets,

                ctx.ts

            )

        ) === JSON.stringify(path)

    );


    return matches.length === 1

        ? Number(matches[0].id)

        : 0;
}


// ==================================================
// MAPPING VALIDATION
// ==================================================

function mappings(rows, limit) {

    if (!Array.isArray(rows) || rows.length > limit) {

        throw Error('Invalid mapping selection.');
    }

    const result = new Map();

    for (const r of rows) {

        if (

            !Number.isInteger(r.sourceid)

            || r.sourceid < 1

            || !Number.isInteger(r.targetcategory)

            || r.targetcategory < 1

            || result.has(r.sourceid)

        ) {

            throw Error('Invalid or duplicate mapping.');
        }

        result.set(r.sourceid, r);
    }

    return result;
}


// ==================================================
// PREVIEW API
// ==================================================

export async function previewApi(action, p = {}) {

    // Preserve all existing plugin API operations.

    if (

        action !== 'cataloguecopypreview'

        && action !== 'cataloguecopy'

    ) {

        return baseApi(action, p);
    }


    const ctx = await context(p);


    // ==============================================
    // COURSE COPY PREVIEW
    // ==============================================

    if (action === 'cataloguecopypreview') {

        const map = mappings(p.mappings, 1000);


        for (const [id, r] of map) {

            if (

                !ctx.courses.some(
                    c => Number(c.id) === id
                )

                || !ctx.targets.some(
                    c => Number(c.id) === r.targetcategory
                )

            ) {

                throw Error(

                    'A mapped course or destination is unavailable.'

                );
            }
        }


        return {

            categories: ctx.targets,

            rows: ctx.courses.map(c => inspect(

                c,

                map.get(Number(c.id))?.targetcategory

                    ?? automatic(c, ctx),

                ctx

            ))

        };
    }


    // ==============================================
    // COPY SELECTED COURSES
    // ==============================================

    const map = mappings(p.rows, 50);


    if (!map.size) {

        throw Error('Select at least one ready course.');
    }


    const jobs = [];


    // Validate the selected entries before saving.

    for (const [id, r] of map) {

        const course = ctx.courses.find(

            c => Number(c.id) === id

        );


        if (!course) {

            throw Error(

                'Source course changed. Preview again.'

            );
        }


        const row = inspect(

            course,

            r.targetcategory,

            ctx

        );


        if (

            row.status !== 'existing'

            && (

                row.status !== 'ready'

                || row.fingerprint !== r.fingerprint

            )

        ) {

            throw Error(

                'Source or destination changed. Preview again.'

            );
        }


        jobs.push({

            course,

            row

        });
    }


    const rows = [];


    for (const { course, row: initial } of jobs) {

        const row = inspect(

            course,

            initial.targetcategory,

            ctx

        );


        if (row.status === 'existing') {

            rows.push(row);

            continue;
        }


        // Reuse the source course PNG.

        const blob = await (

            await fetch(course.imageurl)

        ).blob();


        const image = new File(

            [blob],

            'course.png',

            {
                type: 'image/png'
            }

        );


        // Use the existing catalogue creation API.

        const result = await baseApi(

            'savecatalogue',

            {

                id: 0,

                yearid: ctx.ty,

                semesterid: ctx.ts,

                categoryid: row.targetcategory,

                fullname: course.fullname,

                overview: course.overview,

                image

            }

        );


        ctx.existing.push(result.course);


        rows.push({

            ...row,

            targetid: Number(result.course.id),

            status: 'copied',

            message:

                'Catalogue entry and PNG copied. '
                + 'No actual course or instructor copied.'

        });
    }


    return { rows };
}