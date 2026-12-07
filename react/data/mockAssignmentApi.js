import { mockApi } from './mockData.js';

import {
    validateOverview,
    generateCourseSummary
} from '../utils/courseOverview.js';


// ==================================================
// PREVIEW ACADEMIC CONFIGURATION
// ==================================================

const PREVIEW_CURRENT_SEMESTER = 'Odd Sem';

const academicYears = [

    {
        id: 10,
        name: 'Academic Year 2026-2027',
        semesters: [
            { id: 11, name: 'Odd Sem' },
            { id: 12, name: 'Even Sem' }
        ]
    },

    {
        id: 20,
        name: 'Academic Year 2025-2026',
        semesters: [
            { id: 21, name: 'Odd Sem' },
            { id: 22, name: 'Even Sem' }
        ]
    },

    {
        id: 30,
        name: 'Academic Year 2027-2028',
        semesters: [
            { id: 31, name: 'Odd Sem' },
            { id: 32, name: 'Even Sem' }
        ]
    },

    {
        id: 40,
        name: 'Academic Year 2028-2029',
        semesters: [
            { id: 41, name: 'Odd Sem' },
            { id: 42, name: 'Even Sem' }
        ]
    }

];

let currentYearId = 10;

const rolloverRuns = [];

const rolloverImage =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAF0lEQVR4nGN89voTAymAiSTVoxpopQEAzc8C1fHIh28AAAAASUVORK5CYII=';


function yearState(year) {

    const rank = Number(
        year.name.match(/\d{4}/)?.[0]
    );

    const currentRank = Number(

        academicYears.find(
            y => y.id === currentYearId
        ).name.match(/\d{4}/)[0]

    );

    const status = rank < currentRank

        ? 'locked'

        : year.id === currentYearId

            ? 'current'

            : 'upcoming';

    return {

        ...year,

        startyear: rank,

        status,

        validyear: true,

        closed:
            rolloverRuns.length > 0
            && status === 'locked',

        cataloguewritable:
            status !== 'locked',

        assignmentwritable:
            status === 'current'

    };

}


function academicState() {

    const currentYear = academicYears.find(

        year => year.id === currentYearId

    );

    const currentSemester = currentYear?.semesters.find(

        semester =>
            semester.name === PREVIEW_CURRENT_SEMESTER

    );

    const currentSemesterId =
        currentSemester?.id || 0;

    return {

        currentyearid: currentYearId,

        currentsemesterid: currentSemesterId,

        currentsemestername:
            currentSemester?.name || '',

        years: academicYears.map(year => ({

            ...yearState(year),

            semesters: year.semesters.map(semester => ({

                ...semester,

                iscurrent:
                    semester.id === currentSemesterId

            }))

        })),

        canactivate: true,

        activationrank:
            yearState(currentYear).startyear

    };

}


function requireWritable(categoryid) {

    if (!getCategoryScope(categoryid).cataloguewritable) {

        throw new Error(

            'This academic year is read-only. '
            + 'Catalogue changes are not permitted.'

        );

    }

}


function requireCurrent(yearid) {

    if (Number(yearid) !== currentYearId) {

        throw new Error(

            'Assignments and unassignments are permitted '
            + 'only in the current academic year.'

        );

    }

}


// ==================================================
// PREVIEW CATEGORY HIERARCHY
// ==================================================

const categories = [

    { id: 11, parent: 10, name: 'Odd Sem' },

    { id: 12, parent: 10, name: 'Even Sem' },

    { id: 21, parent: 20, name: 'Odd Sem' },

    { id: 22, parent: 20, name: 'Even Sem' },

    {
        id: 111,
        parent: 11,
        name: 'School of Engineering'
    },

    {
        id: 112,
        parent: 111,
        name: 'Computer Science'
    },

    {
        id: 113,
        parent: 112,
        name: 'Semester 3'
    },

    {
        id: 114,
        parent: 112,
        name: 'Semester 5'
    },

    {
        id: 115,
        parent: 111,
        name: 'Information Technology'
    },

    {
        id: 116,
        parent: 11,
        name: 'School of Science'
    },

    {
        id: 117,
        parent: 116,
        name: 'Mathematics'
    },

    {
        id: 121,
        parent: 12,
        name: 'School of Engineering'
    },

    {
        id: 122,
        parent: 121,
        name: 'Computer Science'
    },

    {
        id: 211,
        parent: 21,
        name: 'School of Engineering'
    },

    {
        id: 221,
        parent: 22,
        name: 'School of Science'
    }

];


const fixtureCategories = [...categories];


for (const [yearid, odd, even, offset] of [

    [30, 31, 32, 300],

    [40, 41, 42, 600]

]) {

    const nextCategoryIds = new Map([

        [10, yearid],

        [11, odd],

        [12, even]

    ]);

    for (const category of fixtureCategories) {

        if (
            category.id === 11
            || category.id === 12
        ) {
            continue;
        }

        if (nextCategoryIds.has(category.parent)) {

            const id = category.id + offset;

            nextCategoryIds.set(category.id, id);

            categories.push({

                ...category,

                id,

                parent: nextCategoryIds.get(
                    category.parent
                )

            });

        }

    }

    categories.push(

        {
            id: odd,
            parent: yearid,
            name: 'Odd Sem'
        },

        {
            id: even,
            parent: yearid,
            name: 'Even Sem'
        }

    );

}


// ==================================================
// COURSE CATALOGUE PREVIEW RECORDS
// ==================================================

const seedCourses = [

    [
        1001,
        113,
        'Operating Systems',
        'This course introduces operating system concepts, '
        + 'process management, CPU scheduling, memory '
        + 'management, deadlocks and file systems.'
    ],

    [
        1002,
        113,
        'Data Structures',
        'This course covers arrays, linked lists, stacks, '
        + 'queues, trees, graphs, searching and sorting algorithms.'
    ],

    [
        1003,
        113,
        'Computer Networks',
        'This course introduces networking models, communication '
        + 'protocols, IP addressing, routing and network security.'
    ],

    [
        1004,
        113,
        'Database Management Systems',
        'This course covers relational databases, SQL, database '
        + 'design, normalization and transaction management.'
    ],

    [
        1005,
        114,
        'Software Engineering',
        'This course introduces software development methodologies, '
        + 'requirements analysis, software design, testing and maintenance.'
    ],

    [
        1006,
        114,
        'Artificial Intelligence',
        'This course introduces intelligent agents, search algorithms, '
        + 'knowledge representation and machine learning fundamentals.'
    ],

    [
        1007,
        115,
        'Web Technology',
        'This course covers HTML, CSS, JavaScript, web application '
        + 'development and client-server communication.'
    ],

    [
        1008,
        115,
        'Cloud Computing',
        'This course introduces cloud service models, virtualization, '
        + 'distributed computing, cloud deployment and security.'
    ],

    [
        1009,
        117,
        'Engineering Mathematics',
        'This course covers calculus, linear algebra, differential '
        + 'equations and mathematical applications in engineering.'
    ],

    [
        1010,
        117,
        'Discrete Mathematics',
        'This course introduces sets, relations, functions, logic, '
        + 'combinatorics and graph theory.'
    ],

    [
        2001,
        122,
        'Machine Learning',
        'This course covers supervised and unsupervised learning, '
        + 'model evaluation, regression, classification and clustering.'
    ],

    [
        2002,
        122,
        'Cyber Security',
        'This course introduces information security principles, '
        + 'cryptography, network threats and security controls.'
    ],

    [
        2003,
        122,
        'Computer Architecture',
        'This course covers processor organization, instruction sets, '
        + 'memory hierarchy and computer system architecture.'
    ],

    [
        3001,
        211,
        'Programming Fundamentals',
        'This course introduces variables, data types, control '
        + 'structures, functions and programming problem-solving techniques.'
    ],

    [
        4001,
        221,
        'Applied Mathematics',
        'This course covers mathematical methods and their '
        + 'applications to scientific and engineering problems.'
    ]

];


const catalogue = seedCourses.map(

    ([id, categoryid, fullname, overview]) => ({

        id,

        categoryid,

        fullname,

        overview,

        imageurl: rolloverImage,

        active: true,

        timecreated: Date.now(),

        timemodified: Date.now()

    })

);


let nextCatalogueId = 4002;


// ==================================================
// EXISTING PREVIEW ASSIGNMENT
// ==================================================

const assignments = new Map();

const seededCourse = catalogue.find(
    course => course.id === 1004
);


assignments.set('1004:301', {

    assignmentid: 5001,

    assignmentstatus: 'active',

    origin: 'generated',

    canunassign: true,

    history: [

        {
            action: 'assigned',

            actor: 'Preview administrator',

            timecreated:
                Math.floor(Date.now() / 1000)
        }

    ],

    catalogueid: 1004,

    userid: 301,

    type: 'teaching',

    courseid: 5001,

    categoryid: seededCourse.categoryid,

    fullname: seededCourse.fullname,

    shortname:
        'database_management_systems_2026-2027_odd_vikramkulkarni',

    instructorname: 'Vikram Kulkarni',

    overview: seededCourse.overview,

    imageurl: seededCourse.imageurl,

    summary: generateCourseSummary(

        'Vikram Kulkarni',

        seededCourse.overview

    ),

    summaryformat: 'html',

    timecreated: Date.now()

});


let nextCourseId = 5002;

const additionalCounts = new Map();


// ==================================================
// ACADEMIC AND CATEGORY HELPERS
// ==================================================

function getScope(yearid, semesterid) {

    const year = academicYears.find(

        item => item.id === Number(yearid)

    );

    const semester = year?.semesters.find(

        item => item.id === Number(semesterid)

    );

    if (!year || !semester) {

        throw new Error(
            'Invalid academic selection.'
        );

    }

    return { year, semester };

}


function getCategory(categoryid) {

    const category = categories.find(

        item => item.id === Number(categoryid)

    );

    if (!category) {

        throw new Error(
            'Course category not found.'
        );

    }

    return category;

}


function getCategoryPath(categoryid) {

    const path = [];

    let category = getCategory(categoryid);

    while (category) {

        path.unshift(category);

        category = categories.find(

            item => item.id === category.parent

        );

    }

    return path;

}


function getCategoryScope(categoryid) {

    const path = getCategoryPath(categoryid);

    const semesterid = path[0].id;

    const year = academicYears.find(

        item => item.semesters.some(

            semester => semester.id === semesterid

        )

    );

    if (!year) {

        throw new Error(

            'Category does not belong to an academic semester.'

        );

    }

    const semester = year.semesters.find(

        item => item.id === semesterid

    );

    return {

        yearid: year.id,

        semesterid: semester.id,

        yearname: year.name,

        semestername: semester.name,

        yearstatus:
            yearState(year).status,

        cataloguewritable:
            yearState(year).cataloguewritable,

        assignmentwritable:
            yearState(year).assignmentwritable,

        categorypath:
            path.map(item => item.name).join(' / ')

    };

}


function getDescendantCategories(categoryid) {

    const category = getCategory(categoryid);

    const children = categories.filter(

        item => item.parent === category.id

    );

    return [

        category,

        ...children.flatMap(

            child => getDescendantCategories(child.id)

        )

    ];

}


function findCourse(id) {

    const course = catalogue.find(

        item => item.id === Number(id)

    );

    if (!course) {

        throw new Error(
            'Course catalogue entry not found.'
        );

    }

    return course;

}


function getCourseAssignments(catalogueid) {

    return [...assignments.values()].filter(

        item => item.catalogueid === Number(catalogueid)

    );

}


function courseDetails(course) {

    return {

        ...course,

        ...getCategoryScope(course.categoryid),

        assignmentcount:

            getCourseAssignments(course.id).filter(

                assignment =>
                    assignment.assignmentstatus === 'active'

            ).length,

        candelete:

            getCategoryScope(course.categoryid).cataloguewritable

            && !getCourseAssignments(course.id).some(

                assignment =>
                    assignment.assignmentstatus === 'active'

            )

    };

}


function buildCategoryNode(
    category,
    includeArchived
) {

    return {

        id: category.id,

        name: category.name,

        courses: catalogue

            .filter(course =>

                course.categoryid === category.id

                && (includeArchived || course.active)

            )

            .map(courseDetails)

            .sort((a, b) =>

                a.fullname.localeCompare(b.fullname)

            ),

        children: categories

            .filter(
                item => item.parent === category.id
            )

            .map(child =>

                buildCategoryNode(
                    child,
                    includeArchived
                )

            )

    };

}


function getCategoryTree(

    semesterid,

    includeArchived = false

) {

    const root = buildCategoryNode(

        getCategory(semesterid),

        includeArchived

    );

    return root.courses.length > 0

        ? [root]

        : root.children;

}


function flattenCourses(nodes) {

    return nodes.flatMap(node => [

        ...(node.courses || []),

        ...flattenCourses(node.children || [])

    ]);

}


function getAssignedIds(userid) {

    return [...assignments.values()]

        .filter(item =>

            item.userid === Number(userid)

            && item.assignmentstatus === 'active'

        )

        .map(item => item.catalogueid);

}


function getCourseCount(user) {

    return Number(user.coursecount || 0)

        + (
            additionalCounts.get(Number(user.id))
            || 0
        );

}


// ==================================================
// IMAGE VALIDATION
// ==================================================

async function readPngImage(file) {

    if (!(file instanceof File)) {

        throw new Error(
            'Select a course image.'
        );

    }

    if (!file.name.toLowerCase().endsWith('.png')) {

        throw new Error(
            'Only PNG images are supported.'
        );

    }

    const maxSize = 5 * 1024 * 1024;

    if (!file.size || file.size > maxSize) {

        throw new Error(

            'Course image is empty or exceeds 5 MB.'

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
            'Invalid PNG image signature.'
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

        || width * height > 16000000

    ) {

        throw new Error(

            'Image dimensions exceed the preview limit.'

        );

    }

    try {

        const bitmap =
            await createImageBitmap(file);

        bitmap.close();

    } catch {

        throw new Error(

            'The PNG image is corrupted or cannot be decoded.'

        );

    }

    return new Promise((resolve, reject) => {

        const reader = new FileReader();

        reader.onload = () =>
            resolve(reader.result);

        reader.onerror = () =>
            reject(
                new Error('Unable to read the course image.')
            );

        reader.readAsDataURL(file);

    });

}


// ==================================================
// GENERATED COURSE SHORT NAME
// ==================================================

function generateShortname(

    course,

    user,

    year,

    semester

) {

    const coursename = course.fullname

        .toLowerCase()

        .trim()

        .replace(/[^\p{L}\p{N}]+/gu, '_')

        .replace(/^_+|_+$/g, '');


    const academicYear = year.name

        .replace(/^Academic Year\s*/i, '')

        .replace(/\s+/g, '');


    const sem = semester.name

        .toLowerCase()

        .split(/\s+/)[0];


    const staffname = user.name

        .toLowerCase()

        .replace(/[^\p{L}\p{N}]+/gu, '');


    const base = [

        coursename,

        academicYear,

        sem,

        staffname

    ].join('_');


    const existing = new Set(

        [...assignments.values()].map(

            item => item.shortname

        )

    );

    let shortname = base;

    let suffix = 1;

    while (existing.has(shortname)) {

        shortname = `${base}_${suffix++}`;

    }

    return shortname;

}


// ==================================================
// EXISTING COURSE MIGRATION PREVIEW
// ==================================================

const legacySources = [

    {
        id: 9001,

        categoryid: 113,

        fullname: 'Digital Logic',

        shortname: 'digital_logic_odd_a',

        overview:
            'Logic gates, Boolean algebra and digital circuit design.',

        users: [
            [301, 'teaching'],
            [201, 'lab']
        ],

        image: 'digital-logic.png'
    },

    {
        id: 9002,

        categoryid: 113,

        fullname: 'Digital Logic',

        shortname: 'digital_logic_odd_b',

        overview:
            'Logic gates, Boolean algebra and digital circuit design.',

        users: [
            [302, 'teaching']
        ],

        image: 'digital-logic.png'
    },

    {
        id: 9003,

        categoryid: 113,

        fullname: 'Operating Systems',

        shortname: 'os_existing_odd',

        overview:
            'Existing course on operating systems.',

        users: [
            [101, 'visiting']
        ],

        image: 'os.png'
    },

    {
        id: 9004,

        categoryid: 114,

        fullname: 'Data Analytics',

        shortname: 'analytics_a',

        overview:
            'Statistical methods and analysis.',

        users: [
            [301, 'teaching']
        ],

        image: 'analytics-a.jpg'
    },

    {
        id: 9005,

        categoryid: 114,

        fullname: 'Data Analytics',

        shortname: 'analytics_b',

        overview:
            'Data processing and visualisation.',

        users: [
            [302, 'teaching']
        ],

        image: 'analytics-b.png'
    },

    {
        id: 9006,

        categoryid: 117,

        fullname: 'Applied Statistics',

        shortname: 'stats_odd',

        overview: '',

        users: [],

        image: ''
    },

    {
        id: 9007,

        categoryid: 113,

        fullname: 'Compiler Design',

        shortname: 'compiler_a',

        overview:
            'Compilation and language processing.',

        users: [
            [303, 'teaching']
        ],

        image: 'compiler.png'
    },

    {
        id: 9008,

        categoryid: 113,

        fullname: 'Compiler Design',

        shortname: 'compiler_b',

        overview:
            'Compilation and language processing.',

        users: [
            [303, 'teaching']
        ],

        image: 'compiler.png'
    },

    {
        id: 9009,

        categoryid: 122,

        fullname: 'Numerical Methods',

        shortname: 'numerical_methods_even',

        overview:
            'Numerical solution of mathematical problems.',

        users: [
            [303, 'teaching']
        ],

        image: 'numerical.png'
    }

];


const mockSourceImage =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=';


let nextImportedAssignmentId = 100000;

let migrationRunning = false;


function mockNameKey(value) {

    return encodeURIComponent(

        String(value)

            .trim()

            .toLowerCase()

            .normalize('NFC')

    );

}


async function existingPreview(params) {

    const { semester } = getScope(

        params.yearid,

        params.semesterid

    );

    const scope =
        getDescendantCategories(semester.id);

    const categoryid =
        Number(params.categoryid || 0);

    if (

        categoryid

        && !scope.some(
            category => category.id === categoryid
        )

    ) {

        throw new Error(
            'Invalid scan category.'
        );

    }

    const ids = new Set(

        getDescendantCategories(

            categoryid || semester.id

        ).map(category => category.id)

    );

    const records = legacySources.filter(

        source => ids.has(source.categoryid)

    );

    const groups = new Map();

    for (const source of records) {

        const key =
            `${source.categoryid}:${mockNameKey(source.fullname)}`;

        if (!groups.has(key)) {

            groups.set(key, []);

        }

        groups.get(key).push(source);

    }

    const rows = [];

    for (const [id, originals] of groups) {

        const first = originals[0];

        const existing = catalogue.find(course =>

            course.categoryid === first.categoryid

            && mockNameKey(course.fullname)
                === mockNameKey(first.fullname)

        );

        const issues = [];

        const warnings = [];

        const sources = [];

        const images = [];

        const seen = new Map();

        const overviews = new Set();

        let newlinks = 0;

        let linked = 0;


        for (const original of originals) {

            const source = {

                id: original.id,

                fullname: original.fullname,

                shortname: original.shortname,

                overview: original.overview,

                url: '',

                instructors: [],

                images: [],

                issues: []

            };


            for (const [userid, type] of original.users) {

                const user = await mockApi(

                    'staffdetails',

                    {
                        userid,
                        type
                    }

                );

                if (

                    seen.has(userid)

                    && seen.get(userid) !== original.id

                ) {

                    issues.push(

                        `${user.name}: teaches more than `
                        + 'one actual course in this group.'

                    );

                }

                seen.set(userid, original.id);

                const prior = existing

                    && assignments.get(

                        `${existing.id}:${userid}`

                    );

                let status = 'New link';


                if (prior) {

                    if (

                        prior.courseid !== source.id

                        || prior.assignmentstatus !== 'active'

                        || prior.type !== type

                    ) {

                        status = 'Conflict';

                        issues.push(

                            `${user.name}: conflicts `
                            + 'with a previous assignment.'

                        );

                    } else {

                        status = 'Already linked';

                        linked++;

                    }

                } else {

                    newlinks++;

                }


                source.instructors.push({

                    userid,

                    type,

                    name: user.name,

                    fullname:
                        user.fullname || user.name,

                    status

                });

            }


            for (const prior of assignments.values()) {

                if (

                    prior.courseid === source.id

                    && prior.catalogueid !== existing?.id

                ) {

                    issues.push(

                        `${source.shortname}: linked to a `
                        + 'different course catalogue entry.'

                    );

                }

            }


            if (!source.instructors.length) {

                warnings.push(

                    `${source.shortname}: no eligible `
                    + 'configured instructor found.'

                );

            }


            if (source.overview) {

                overviews.add(source.overview);

            }


            if (original.image) {

                const image = {

                    id: source.id + 10000,

                    name: original.image,

                    mime: original.image.endsWith('.jpg')

                        ? 'image/jpeg'

                        : 'image/png',

                    hash: original.image,

                    course: source.shortname

                };

                source.images.push(image);

                images.push(image);

            }

            sources.push(source);

        }


        const overview = overviews.size === 1

            ? [...overviews][0]

            : '';


        const imageid =

            images.length

            && new Set(
                images.map(image => image.hash)
            ).size === 1

                ? images[0].id

                : 0;


        const missing = sources.some(

            source => !source.overview

        );


        if (!existing && overviews.size > 1) {

            warnings.push(

                'Different course descriptions: '
                + 'select or enter the correct overview.'

            );

        }


        if (!existing && missing) {

            warnings.push(

                'At least one source has no usable overview.'

            );

        }


        if (!existing && !imageid) {

            warnings.push(

                'Choose an existing course image or upload a PNG.'

            );

        }


        const status = issues.length

            ? 'blocked'

            : existing && !newlinks

                ? 'existing'

                : (
                    !existing
                    && (!overview || !imageid || missing)
                ) || warnings.length

                    ? 'review'

                    : 'ready';


        const group = {

            id,

            categoryid: first.categoryid,

            categorypath:

                getCategoryScope(
                    first.categoryid
                ).categorypath,

            fullname: first.fullname,

            catalogueid:
                existing?.id || 0,

            archived:

                Boolean(
                    existing && !existing.active
                ),

            sourcecount: sources.length,

            newlinks,

            linked,

            status,

            overview:
                existing?.overview ?? overview,

            imageid,

            images,

            sources,

            issues: [...new Set(issues)],

            warnings

        };


        group.fingerprint =
            JSON.stringify(group);

        rows.push(group);

    }


    return {

        groups: rows,

        sourcecount: records.length

    };

}


// ==================================================
// IMPORT EXISTING COURSES
// ==================================================

async function importExisting(params) {

    if (migrationRunning) {

        throw new Error(
            'Another import is running.'
        );

    }

    migrationRunning = true;

    try {

        const { groups } =
            await existingPreview(params);

        const group = groups.find(

            item => item.id ===
                `${params.categoryid}:${params.namekey}`

        );

        if (!group || !params.reviewed) {

            throw new Error(

                'Review and approve the source group first.'

            );

        }


        if (group.status === 'existing') {

            return {

                status: 'existing',

                created: 0,

                linked: 0,

                catalogueid: group.catalogueid

            };

        }


        if (group.status === 'blocked') {

            throw new Error(

                'This group contains conflicting relationships.'

            );

        }


        if (group.fingerprint !== params.fingerprint) {

            throw new Error(

                'Source data changed after review. Scan again.'

            );

        }


        let catalogueid = group.catalogueid;

        let created = 0;

        let linked = 0;


        if (!catalogueid) {

            const overview =
                validateOverview(params.overview);

            if (

                !params.image

                && !group.images.some(

                    image => image.id === Number(params.imageid)

                )

            ) {

                throw new Error(

                    'Select a source image or upload a PNG.'

                );

            }


            const imageurl = params.image

                ? await readPngImage(params.image)

                : mockSourceImage;


            if (catalogue.some(course =>

                course.categoryid === group.categoryid

                && mockNameKey(course.fullname)
                    === mockNameKey(group.fullname)

            )) {

                throw new Error(

                    'The catalogue changed. Scan again.'

                );

            }


            catalogueid = nextCatalogueId++;

            created = 1;


            catalogue.push({

                id: catalogueid,

                categoryid: group.categoryid,

                fullname: group.fullname,

                overview,

                imageurl,

                active: true,

                timecreated: Date.now(),

                timemodified: Date.now()

            });

        }


        for (const source of group.sources) {

            for (const instructor of source.instructors) {

                if (instructor.status !== 'New link') {

                    continue;

                }


                assignments.set(

                    `${catalogueid}:${instructor.userid}`,

                    {

                        assignmentid:
                            nextImportedAssignmentId++,

                        catalogueid,

                        userid: instructor.userid,

                        type: instructor.type,

                        courseid: source.id,

                        categoryid: group.categoryid,

                        fullname: source.fullname,

                        shortname: source.shortname,

                        instructorname: instructor.fullname,

                        overview: source.overview,

                        origin: 'imported',

                        assignmentstatus: 'active',

                        canunassign: false,

                        history: [

                            {
                                action: 'imported',

                                actor: 'Preview administrator',

                                timecreated:
                                    Math.floor(Date.now() / 1000)
                            }

                        ],

                        timecreated: Date.now()

                    }

                );

                linked++;

            }

        }


        return {

            status: 'imported',

            created,

            linked,

            catalogueid

        };

    } finally {

        migrationRunning = false;

    }

}


// ==================================================
// ACADEMIC YEAR ROLLOVER
// ==================================================

function rolloverSourceCourses(sourceid) {

    return catalogue.filter(course =>

        course.active

        && getCategoryScope(
            course.categoryid
        ).yearid === sourceid

    );

}


function rolloverInspect(course, targetid) {

    const path =
        getCategoryPath(course.categoryid);

    const sourcepath =
        path.map(category => category.name).join(' / ');

    const target = academicYears.find(

        year => year.id === targetid

    );


    const row = {

        sourceid: course.id,

        fullname: course.fullname,

        sourcepath,

        targetpath: '',

        targetcategory: 0,

        targetid: 0,

        status: 'ready',

        message: 'Ready to copy.'

    };


    try {

        const sems = target.semesters.filter(

            semester => semester.name === path[0].name

        );

        if (sems.length !== 1) {

            throw new Error(

                'Missing or ambiguous semester.'

            );

        }


        let id = sems[0].id;


        for (const segment of path.slice(1)) {

            const matches = categories.filter(category =>

                category.parent === id

                && category.name === segment.name

            );

            if (matches.length !== 1) {

                throw new Error(

                    'Missing or ambiguous destination category: '
                    + sourcepath

                );

            }

            id = matches[0].id;

        }


        row.targetcategory = id;

        row.targetpath =
            getCategoryScope(id).categorypath;


        const existing = catalogue.find(item =>

            item.categoryid === id

            && mockNameKey(item.fullname)
                === mockNameKey(course.fullname)

        );


        if (existing) {

            row.status = 'existing';

            row.targetid = existing.id;

            row.message =

                'Destination course already exists; '
                + 'preserved without changes.';

        } else if (!course.imageurl) {

            throw new Error(

                'The source PNG image is missing.'

            );

        }

    } catch (error) {

        row.status = 'blocked';

        row.message = error.message;

    }

    return row;

}


function processMockRollover() {

    const run = rolloverRuns[0];

    if (!run || run.status !== 'pending') {

        return;

    }


    for (const row of run.rows

        .filter(item => item.status === 'pending')

        .slice(0, 50)

    ) {

        const source = catalogue.find(course =>

            course.id === row.sourceid

            && course.active

        );


        if (!source) {

            row.status = 'blocked';

            row.message =
                'The source course is missing or archived.';

            continue;

        }


        Object.assign(

            row,

            rolloverInspect(
                source,
                run.targetyear
            )

        );


        if (row.status === 'ready') {

            const id = nextCatalogueId++;


            catalogue.push({

                id,

                categoryid: row.targetcategory,

                fullname: source.fullname,

                overview: source.overview,

                imageurl: source.imageurl,

                active: true,

                timecreated: Date.now(),

                timemodified: Date.now()

            });


            row.targetid = id;

            row.status = 'copied';

            row.message =

                'Course catalogue entry and PNG copied. '
                + 'No instructor or actual course copied.';

        }

    }


    run.status = run.rows.some(

        row => row.status === 'pending'

    )

        ? 'pending'

        : run.rows.some(

            row => row.status === 'blocked'

        )

            ? 'blocked'

            : 'complete';


    run.timemodified =
        Math.floor(Date.now() / 1000);

}


function rolloverStatus() {

    return {

        ...academicState(),

        runs: rolloverRuns.map(run => ({

            ...run,

            rows: run.rows.map(
                row => ({ ...row })
            ),

            counts: Object.fromEntries(

                [
                    'pending',
                    'copied',
                    'existing',
                    'blocked'
                ].map(status => [

                    status,

                    run.rows.filter(

                        row => row.status === status

                    ).length

                ])

            )

        }))

    };

}


// ==================================================
// PREVIEW API
// ==================================================

export async function previewApi(
    action,
    params = {}
) {

    switch (action) {


        // ------------------------------------------
        // ACADEMIC YEAR ROLLOVER
        // ------------------------------------------

        case 'rolloverstatus':

            return rolloverStatus();


        case 'rolloverprocess':

            processMockRollover();

            return rolloverStatus();


        case 'rolloverretry': {

            const run = rolloverRuns[0];

            if (

                !run

                || run.id !== Number(params.runid)

                || !run.sourceyear

            ) {

                throw new Error(

                    'Only the current rollover can be retried.'

                );

            }


            for (
                const course
                of rolloverSourceCourses(run.sourceyear)
            ) {

                if (!run.rows.some(

                    row => row.sourceid === course.id

                )) {

                    run.rows.push({

                        ...rolloverInspect(

                            course,

                            run.targetyear

                        ),

                        status: 'pending'

                    });

                }

            }


            for (const row of run.rows) {

                if (row.status === 'blocked') {

                    row.status = 'pending';

                }

            }


            run.status = 'pending';

            processMockRollover();

            return rolloverStatus();

        }


        // ------------------------------------------
        // COURSE MIGRATION
        // ------------------------------------------

        case 'existingcourses':

            return existingPreview(params);


        case 'existingimport':

            return importExisting(params);


        // ------------------------------------------
        // DASHBOARD
        // ------------------------------------------

        case 'dashboard': {

            const result =
                await mockApi(action, params);

            return {

                ...result,

                counts: {

                    ...result.counts,

                    courses: catalogue.filter(

                        course => course.active

                    ).length

                }

            };

        }


        // ------------------------------------------
        // FACULTY AND INSTRUCTOR DIRECTORY
        // ------------------------------------------

        case 'staff': {

            const result =
                await mockApi(action, params);

            return {

                ...result,

                rows: result.rows.map(user => ({

                    ...user,

                    coursecount: getCourseCount(user)

                }))

            };

        }


        case 'staffdetails': {

            const user =
                await mockApi(action, params);

            return {

                ...user,

                coursecount: getCourseCount(user)

            };

        }


        // ------------------------------------------
        // CURRENT YEAR AND SEMESTER
        // ------------------------------------------

        case 'academic':

            return academicState();


        // ------------------------------------------
        // COURSE CATEGORIES
        // ------------------------------------------

        case 'categories': {

            const { semester } = getScope(

                params.yearid,

                params.semesterid

            );

            return {

                categories:

                    getDescendantCategories(
                        semester.id
                    ).map(category => ({

                        ...category,

                        path:

                            getCategoryPath(category.id)

                                .map(item => item.name)

                                .join(' / ')

                    }))

            };

        }


        // ------------------------------------------
        // COURSE CATALOGUE
        // ------------------------------------------

        case 'catalogue': {

            const { semester } = getScope(

                params.yearid,

                params.semesterid

            );

            return {

                nodes: getCategoryTree(

                    semester.id,

                    Boolean(params.includearchived)

                )

            };

        }


        case 'cataloguecourse':

            return courseDetails(
                findCourse(params.id)
            );


        // ------------------------------------------
        // CREATE OR UPDATE CATALOGUE ENTRY
        // ------------------------------------------

        case 'savecatalogue': {

            const { semester } = getScope(

                params.yearid,

                params.semesterid

            );

            const categoryid =
                Number(params.categoryid);

            const fullname =
                String(params.fullname || '').trim();

            const overview =
                validateOverview(params.overview);

            const id =
                Number(params.id || 0);


            const existing = id

                ? findCourse(id)

                : null;


            requireWritable(categoryid);


            if (existing) {

                requireWritable(existing.categoryid);

                if (

                    getCategoryScope(

                        existing.categoryid

                    ).yearid !== Number(params.yearid)

                ) {

                    throw new Error(

                        'Course catalogue entries cannot '
                        + 'be moved between academic years.'

                    );

                }

            }


            if (!fullname || fullname.length > 254) {

                throw new Error(

                    'Enter a course full name of up to 254 characters.'

                );

            }


            const validCategory =

                getDescendantCategories(

                    semester.id

                ).some(

                    category => category.id === categoryid

                );


            if (!validCategory) {

                throw new Error(

                    'Select a valid LearningPlex category.'

                );

            }


            function checkDuplicate() {

                const duplicate = catalogue.some(course =>

                    course.id !== id

                    && course.categoryid === categoryid

                    && course.fullname.trim().toLowerCase()

                        === fullname.toLowerCase()

                );


                if (duplicate) {

                    throw new Error(

                        'A course catalogue entry with this '
                        + 'name already exists in the selected '
                        + 'category. Check archived courses.'

                    );

                }

            }


            checkDuplicate();


            let imageurl =
                existing?.imageurl || '';


            if (params.image) {

                imageurl =
                    await readPngImage(params.image);

            } else if (!existing) {

                throw new Error(

                    'A course image is required.'

                );

            }


            checkDuplicate();

            requireWritable(categoryid);


            if (existing) {

                requireWritable(existing.categoryid);

            }


            const record = {

                id:
                    existing?.id || nextCatalogueId++,

                categoryid,

                fullname,

                overview,

                imageurl,

                active:
                    existing?.active ?? true,

                timecreated:
                    existing?.timecreated || Date.now(),

                timemodified:
                    Date.now()

            };


            if (existing) {

                const index = catalogue.findIndex(

                    course => course.id === id

                );

                catalogue[index] = record;

            } else {

                catalogue.push(record);

            }


            return {

                course: courseDetails(record)

            };

        }


        // ------------------------------------------
        // ARCHIVE OR RESTORE CATALOGUE ENTRY
        // ------------------------------------------

        case 'setcatalogueactive': {

            const course =
                findCourse(params.id);

            requireWritable(course.categoryid);

            course.active =
                Boolean(params.active);

            course.timemodified =
                Date.now();


            return {

                course: courseDetails(course)

            };

        }


        // ------------------------------------------
        // DELETE CATALOGUE ENTRY
        // ------------------------------------------

        case 'deletecatalogue': {

            const course =
                findCourse(params.id);

            requireWritable(course.categoryid);

            const links =
                getCourseAssignments(course.id);


            if (links.some(assignment =>

                assignment.assignmentstatus === 'active'

                || assignment.origin === 'imported'

            )) {

                throw new Error(

                    'Active or imported relationships '
                    + 'prevent deletion.'

                );

            }


            for (const assignment of links) {

                assignments.delete(

                    `${assignment.catalogueid}:${assignment.userid}`

                );

            }


            catalogue.splice(

                catalogue.indexOf(course),

                1

            );


            return {

                id: course.id,

                deleted: true

            };

        }


        // ------------------------------------------
        // UNASSIGN AND DELETE GENERATED COURSE
        // ------------------------------------------

        case 'unassigncourse': {

            const row = [...assignments.values()].find(

                assignment => assignment.assignmentid

                    === Number(params.assignmentid)

            );


            if (!row) {

                throw new Error(

                    'This instructor relationship no longer exists.'

                );

            }


            requireCurrent(

                getCategoryScope(

                    findCourse(row.catalogueid).categoryid

                ).yearid

            );


            requireCurrent(

                getCategoryScope(row.categoryid).yearid

            );


            if (

                row.origin === 'imported'

                || !row.canunassign

            ) {

                throw new Error(

                    'Existing enrolment — manage in LearningPlex.'

                );

            }


            assignments.delete(

                `${row.catalogueid}:${row.userid}`

            );


            if (row.assignmentstatus === 'active') {

                additionalCounts.set(

                    row.userid,

                    (
                        additionalCounts.get(row.userid)
                        || 0
                    ) - 1

                );

            }


            return {

                assignmentid: row.assignmentid,

                active: false,

                coursedeleted: true,

                otheractiveenrolment: false

            };

        }


        // ------------------------------------------
        // ASSIGNED INSTRUCTORS
        // ------------------------------------------

        case 'catalogueinstructors': {

            const course =
                findCourse(params.id);


            const rows = await Promise.all(

                getCourseAssignments(course.id).map(

                    async assignment => {

                        const user = await mockApi(

                            'staffdetails',

                            {

                                userid: assignment.userid,

                                type: assignment.type

                            }

                        );


                        return {

                            ...assignment,

                            canunassign:

                                getCategoryScope(

                                    course.categoryid

                                ).assignmentwritable

                                && assignment.canunassign,

                            name: user.name,

                            designation: user.designation,

                            department: user.department,

                            school: user.school,

                            email: user.email

                        };

                    }

                )

            );


            return {

                course: courseDetails(course),

                rows

            };

        }


        // ------------------------------------------
        // AVAILABLE COURSE TREE
        // ------------------------------------------

        case 'coursetree': {

            const { semester } = getScope(

                params.yearid,

                params.semesterid

            );


            await mockApi(

                'staffdetails',

                {

                    userid: Number(params.userid),

                    type: params.type

                }

            );


            return {

                nodes: getCategoryTree(semester.id),

                assignedids:
                    getAssignedIds(params.userid)

            };

        }


        // ------------------------------------------
        // ASSIGN COURSES
        // ------------------------------------------

        case 'assigncourses': {

            requireCurrent(params.yearid);


            const userid =
                Number(params.userid);


            const user = await mockApi(

                'staffdetails',

                {

                    userid,

                    type: params.type

                }

            );


            const { year, semester } = getScope(

                params.yearid,

                params.semesterid

            );


            const catalogueids = [

                ...new Set(

                    (params.catalogueids || []).map(Number)

                )

            ];


            if (!catalogueids.length) {

                throw new Error(

                    'Select at least one course.'

                );

            }


            const availableCourses = flattenCourses(

                getCategoryTree(semester.id)

            );


            const courseMap = new Map(

                availableCourses.map(

                    course => [course.id, course]

                )

            );


            for (const id of catalogueids) {

                const course = courseMap.get(id);


                if (!course) {

                    throw new Error(

                        'A selected course is invalid or archived.'

                    );

                }


                validateOverview(course.overview);


                const prior = assignments.get(

                    `${id}:${userid}`

                );


                if (prior?.assignmentstatus === 'unassigned') {

                    throw new Error(

                        'Delete the previous actual course '
                        + 'before assigning again.'

                    );

                }

            }


            const created = [];

            const skipped = [];

            const reactivated = [];


            requireCurrent(params.yearid);


            for (const id of catalogueids) {

                const key =
                    `${id}:${userid}`;

                const course =
                    courseMap.get(id);


                if (assignments.has(key)) {

                    skipped.push({

                        catalogueid: id,

                        fullname: course.fullname

                    });

                    continue;

                }


                const instructorname =
                    user.fullname || user.name;


                const summary = generateCourseSummary(

                    instructorname,

                    course.overview

                );


                const assignment = {

                    catalogueid: id,

                    userid,

                    type: params.type,

                    assignmentid: nextCourseId,

                    assignmentstatus: 'active',

                    origin: 'generated',

                    canunassign: true,

                    history: [

                        {

                            action: 'assigned',

                            actor: 'Preview administrator',

                            timecreated:
                                Math.floor(Date.now() / 1000)

                        }

                    ],

                    courseid: nextCourseId++,

                    categoryid: course.categoryid,

                    fullname: course.fullname,

                    shortname: generateShortname(

                        course,

                        user,

                        year,

                        semester

                    ),

                    instructorname,

                    overview: course.overview,

                    imageurl: course.imageurl,

                    summary,

                    summaryformat: 'html',

                    sections: [

                        'Course Pre Requisite',

                        'Unit 1',

                        'Unit 2',

                        'Unit 3',

                        'Unit 4',

                        'Unit 5'

                    ],

                    announcements: false,

                    timecreated: Date.now()

                };


                assignments.set(

                    key,

                    assignment

                );


                created.push(assignment);

            }


            additionalCounts.set(

                userid,

                (
                    additionalCounts.get(userid)
                    || 0
                ) + created.length

            );


            return {

                created,

                reactivated,

                skipped,

                assignedids:
                    getAssignedIds(userid),

                coursecount:
                    getCourseCount(user)

            };

        }


        // ------------------------------------------
        // OTHER PREVIEW OPERATIONS
        // ------------------------------------------

        default:

            return mockApi(action, params);

    }

}