import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(
    fileURLToPath(import.meta.url)
);

const edits = new Map();

const read = f =>
    edits.get(f) ??
    fs.readFileSync(
        path.join(root, f),
        'utf8'
    ).replace(/\r\n/g, '\n');

const put = (f, s) =>
    edits.set(
        f,
        s.endsWith('\n') ? s : s + '\n'
    );


// ==================================================
// SAFE SOURCE REPLACEMENT HELPERS
// ==================================================

function replace(f, re, value) {

    const s = read(f);

    const matches = [
        ...s.matchAll(
            new RegExp(
                re.source,
                re.flags.replace('g', '') + 'g'
            )
        )
    ];

    if (matches.length !== 1) {

        throw Error(
            f + ': expected one match for ' + re
        );

    }

    put(f, s.replace(re, () => value));

}


function span(f, start, end, value) {

    const s = read(f);

    const a = s.indexOf(start);

    const b = s.indexOf(
        end,
        a + start.length
    );

    if (
        a < 0 ||
        b < 0 ||
        s.indexOf(start, a + start.length) >= 0
    ) {

        throw Error(
            f + ': unexpected source near ' + start
        );

    }

    put(
        f,
        s.slice(0, a) + value + s.slice(b)
    );

}


function addImport(f) {

    if (
        read(f).includes('useCascadingFilters.js')
    ) {

        throw Error(f + ': already updated');

    }

    put(
        f,
        "import { useCascadingFilters } from '../utils/useCascadingFilters.js';\n"
        + read(f)
    );

}


// ==================================================
// NEW SHARED CASCADING FILTER UTILITY
// ==================================================
//
// Each dropdown respects every other selected filter,
// but ignores its own selection when generating options.
//
// Invalid selections are automatically cleared.
// Pagination resets when a selection becomes invalid.


put(
    'react/utils/cascadingFilters.js',

    String.raw`export function cascadingState(
    query,
    definitions,
    find,
    ready = true
) {

    const effective = { ...query };


    // Validate the selected filters against
    // the complete available dataset.

    if (ready) {

        for (const d of definitions) {

            effective[d.key] = d.all;

        }


        for (const d of definitions) {

            const value = query[d.key] ?? d.all;

            if (
                value !== d.all &&
                find({
                    ...effective,
                    [d.key]: value
                }).length
            ) {

                effective[d.key] = value;

            }

        }

    }


    const changed = definitions.some(

        d => effective[d.key] !== query[d.key]

    );


    if (changed && 'page' in effective) {

        effective.page = 0;

    }


    // Generate each dropdown from records
    // matching every other selected filter.

    const controls = definitions.map(d => {

        const pool = find({

            ...effective,

            [d.key]: d.all

        });


        const options = typeof d.options === 'function'

            ? d.options(pool)

            : d.options.filter(o =>

                o.value === d.all

                || find({

                    ...effective,

                    [d.key]: o.value

                }).length > 0

            );


        return {

            key: d.key,

            label: d.label,

            value: effective[d.key],

            options

        };

    });


    return {

        query: effective,

        changed,

        controls,

        result: find(effective)

    };

}
`

);


// ==================================================
// NEW SHARED REACT HOOK
// ==================================================


put(
    'react/utils/useCascadingFilters.js',

    String.raw`import { useEffect } from 'react';

import {
    cascadingState
} from './cascadingFilters.js';


export function useCascadingFilters(

    query,

    setQuery,

    definitions,

    find,

    ready = true,

    onChange

) {

    const state = cascadingState(

        query,

        definitions,

        find,

        ready

    );


    // Clear invalid selections only after
    // the relevant data has finished loading.

    useEffect(() => {

        if (!ready || !state.changed) {
            return;
        }

        setQuery(previous =>

            previous === query

                ? state.query

                : previous

        );

    });


    return {

        ...state,

        controls: state.controls.map(control => ({

            ...control,

            onChange: value => {

                if (onChange) {

                    onChange(control.key, value);

                } else {

                    setQuery(previous => ({

                        ...previous,

                        [control.key]: value,

                        ...(
                            'page' in previous
                                ? { page: 0 }
                                : {}
                        )

                    }));

                }

            }

        }))

    };

}
`

);


// ==================================================
// SERVER-SIDE FACULTY LISTING
// ==================================================
//
// Visiting Faculty, Laboratory personnel and
// Teaching Staff share this PHP service.
//
// Keep all existing role and enrolment checks.
// Calculate filter options before pagination.


let f = 'classes/local/staff_listing.php';


span(

    f,

    '        $departments = [];',

    '        // Sort the complete filtered result,',

    String.raw`        $eligible = [];

        try {

            foreach ($records as $user) {

                $row = [

                    'id' => (int)$user->id,

                    'type' => $type,

                    'name' => staff::name($user),

                    'designation' =>
                        (string)$user->idnumber,

                    'department' =>
                        trim((string)$user->department),

                    'school' =>
                        trim((string)$user->institution),

                    'email' =>
                        (string)$user->email,

                    'coursecount' =>
                        (int)$user->coursecount,

                ];


                $haystack = \core_text::strtolower(

                    implode(' ', [

                        $row['name'],

                        $row['designation'],

                        $row['department'],

                        $row['school'],

                    ])

                );


                if (
                    $search === ''
                    || str_contains($haystack, $search)
                ) {

                    $eligible[] = $row;

                }

            }

        } finally {

            $records->close();

        }


        // Unrestricted filter values.

        $all = [

            'department' => '',

            'school' => '',

            'coursestatus' => 'all',

        ];


        $requested = [

            'department' => $department,

            'school' => $school,

            'coursestatus' => $status,

        ];


        // Determine whether a user matches
        // a given combination of filters.

        $matches = static function(
            array $row,
            array $q
        ): bool {

            return (

                $q['department'] === ''

                || $row['department'] === $q['department']

            )

            && (

                $q['school'] === ''

                || $row['school'] === $q['school']

            )

            && (

                $q['coursestatus'] === 'all'

                || $q['coursestatus'] === (

                    $row['coursecount'] > 0

                        ? 'with'

                        : 'without'

                )

            );

        };


        $find = static fn(array $q): array =>

            array_values(

                array_filter(

                    $eligible,

                    static fn(array $row): bool =>

                        $matches($row, $q)

                )

            );


        // Remove selections that no longer have
        // matching records.

        $selection = $all;


        foreach ($all as $key => $default) {

            $candidate = array_replace(

                $selection,

                [$key => $requested[$key]]

            );


            if (

                $requested[$key] !== $default

                && $find($candidate)

            ) {

                $selection = $candidate;

            }

        }


        if ($selection !== $requested) {

            $page = 0;

        }


        // Department options depend on the selected
        // school, course status and search.

        $departments = self::unique_values(

            array_column(

                $find(

                    array_replace(

                        $selection,

                        ['department' => '']

                    )

                ),

                'department'

            )

        );


        // School options depend on the selected
        // department, course status and search.

        $schools = self::unique_values(

            array_column(

                $find(

                    array_replace(

                        $selection,

                        ['school' => '']

                    )

                ),

                'school'

            )

        );


        // Course status options depend on the selected
        // department, school and search.

        $statuses = array_values(

            array_unique(

                array_map(

                    static fn(array $row): string =>

                        $row['coursecount'] > 0

                            ? 'with'

                            : 'without',

                    $find(

                        array_replace(

                            $selection,

                            ['coursestatus' => 'all']

                        )

                    )

                )

            )

        );


        // Complete filtered result before pagination.

        $rows = $find($selection);


`

);


replace(

    f,

    /'filters'\s*=>\s*\[\s*'departments'\s*=>\s*self::unique_values\(\$departments\),\s*'schools'\s*=>\s*self::unique_values\(\$schools\),\s*\],/,

    String.raw`'filters' => [

                'departments' => $departments,

                'schools' => $schools,

                'coursestatus' => $statuses,

            ],

            'selection' => $selection,`

);


// ==================================================
// SHARED TABLE CONTROLS
// ==================================================
//
// Disable dropdowns while the server is returning
// updated options. Search remains available.


f = 'react/components/TableControls.jsx';


replace(

    f,

    /onReset,\s*disabled = false\s*\}\) \{/,

    `onReset,
    disabled = false,
    filtersDisabled = false
}) {`

);


replace(

    f,

    /value=\{filter.value\}\s*disabled=\{disabled\}/,

    `value={filter.value}
                        disabled={disabled || filtersDisabled}`

);


// ==================================================
// VISITING FACULTY / LABORATORY / TEACHING STAFF
// ==================================================


f = 'react/pages/StaffList.jsx';


replace(

    f,

    /setOptions\(data\.filters \?\? \{\s*departments: \[\],\s*schools: \[\]\s*\}\);/,

    String.raw`setOptions(data.filters || {});


                // Apply validated selections
                // returned by the server.

                if (

                    data.selection

                    && [

                        'department',

                        'school',

                        'coursestatus'

                    ].some(

                        key => data.selection[key] !== query[key]

                    )

                ) {

                    setQuery(previous =>

                        previous === query

                            ? {

                                ...previous,

                                ...data.selection,

                                page: 0

                            }

                            : previous

                    );

                }`

);


span(

    f,

    '            options: [',

    '            onChange: coursestatus',

    `            options: [

                {
                    value: 'all',
                    label: 'All ' + config.title
                },

                ...[

                    {
                        value: 'with',
                        label: 'With Active Courses'
                    },

                    {
                        value: 'without',
                        label: 'Without Active Courses'
                    }

                ].filter(o =>

                    (options.coursestatus || []).includes(o.value)

                )

            ],

`

);


replace(

    f,

    /filters=\{filters\}/,

    `filters={filters}
                    filtersDisabled={loading}`

);


// ==================================================
// STANDALONE PREVIEW API
// ==================================================
//
// Use all preview records, including dynamically
// updated course counts.


put(

    'react/data/mockStaffListApi.js',

    String.raw`import {
    previewApi as baseApi
} from './mockBulkApi.js';

import {
    cascadingState
} from '../utils/cascadingFilters.js';

import {

    optionsFor,

    option,

    sortedRows,

    pageRows

} from '../utils/listTools.js';


async function getAllStaff(type) {

    const first = await baseApi('staff', {

        type,

        search: '',

        page: 0

    });


    const rows = [...first.rows];


    for (

        let page = 1;

        page < Math.ceil(first.total / first.pagesize);

        page++

    ) {

        const result = await baseApi('staff', {

            type,

            search: '',

            page

        });

        rows.push(...result.rows);

    }


    return rows;

}


export async function previewApi(
    action,
    params = {}
) {

    if (action !== 'staff') {

        return baseApi(action, params);

    }


    const rows = await getAllStaff(params.type);


    const query = {

        department: '',

        school: '',

        coursestatus: 'all',

        search: '',

        page: 0,

        ...params

    };


    const defs = [

        {

            key: 'department',

            all: '',

            options: r => optionsFor(

                r,

                'department',

                'All Departments'

            )

        },

        {

            key: 'school',

            all: '',

            options: r => optionsFor(

                r,

                'school',

                'All Schools'

            )

        },

        {

            key: 'coursestatus',

            all: 'all',

            options: [

                option('all', 'All'),

                option('with', 'With'),

                option('without', 'Without')

            ]

        }

    ];


    const find = q => rows.filter(r =>

        [

            r.name,

            r.designation,

            r.department,

            r.school

        ].join(' ').toLowerCase().includes(

            String(q.search).trim().toLowerCase()

        )

        && (

            !q.department

            || String(r.department ?? '').trim() === q.department

        )

        && (

            !q.school

            || String(r.school ?? '').trim() === q.school

        )

        && (

            q.coursestatus === 'all'

            || q.coursestatus === (

                Number(r.coursecount) > 0

                    ? 'with'

                    : 'without'

            )

        )

    );


    const state = cascadingState(

        query,

        defs,

        find

    );


    const size = [10, 20, 50, 100].includes(

        Number(params.pagesize)

    )

        ? Number(params.pagesize)

        : 20;


    const sort = [

        'name',

        'designation',

        'department',

        'school',

        'coursecount'

    ].includes(params.sort)

        ? params.sort

        : 'name';


    const ordered = sortedRows(

        state.result,

        sort,

        params.direction

    );


    const paged = pageRows(

        ordered,

        Math.max(

            0,

            Math.floor(Number(state.query.page) || 0)

        ),

        size

    );


    const values = key => state.controls

        .find(c => c.key === key)

        .options

        .map(o => o.value)

        .filter(v => v !== '' && v !== 'all');


    return {

        rows: paged.rows,

        total: ordered.length,

        page: paged.page,

        pagesize: size,

        filters: {

            departments: values('department'),

            schools: values('school'),

            coursestatus: values('coursestatus')

        },

        selection: {

            department: state.query.department,

            school: state.query.school,

            coursestatus: state.query.coursestatus

        }

    };

}
`

);


// ==================================================
// ASSIGN COURSES PAGE
// ==================================================
//
// Category and Assignment Status work together.
// Parent categories include matching descendants.


f = 'react/pages/AssignCourses.jsx';

addImport(f);


span(

    f,

    '    const filteredNodes =',

    '    const visibleCourses =',

    String.raw`    const facet = useCascadingFilters(

        filters,

        setFilters,

        [

            {

                key: 'category',

                label: 'Category',

                all: '',

                options: categoryOptions

            },

            {

                key: 'status',

                label: 'Assignment Status',

                all: 'all',

                options: [

                    option('all', 'All Courses'),

                    option('available', 'Available / Unassigned'),

                    option('assigned', 'Already Assigned')

                ]

            }

        ],

        q => filterCourseTree(nodes, {

            ...q,

            predicate: course =>

                q.status === 'all'

                || (

                    q.status === 'assigned'

                        ? assigned.has(Number(course.id))

                        : !assigned.has(Number(course.id))

                )

        }),

        !loading && !error && !busy,

        updateFilter

    );


    const filteredNodes = facet.result;


`

);


span(

    f,

    '    const controls = [',

    '    const selectedCourses =',

    String.raw`    const controls = [

        ...facet.controls,

        {

            key: 'sort',

            label: 'Sort Within Categories',

            options: treeSortOptions,

            value: filters.sort,

            onChange: value => updateFilter('sort', value)

        }

    ];


`

);


// ==================================================
// COURSE CATALOGUE PAGE
// ==================================================
//
// Category, Course Status and Instructor Assignments
// are all interdependent.


f = 'react/pages/CourseCatalogue.jsx';

addImport(f);


replace(

    f,

    /const \[nodes, setNodes\] = useState\(\[\]\);/,

    `const [nodes, setNodes] = useState([]);

    const [loadedScope, setLoadedScope] = useState('');`

);


replace(

    f,

    /if\s*\(active\)\s*(?:\{\s*setNodes\(data\.nodes\);\s*\}|setNodes\(data\.nodes\);)/,

    String.raw`if (active) {

                    setNodes(data.nodes);

                    setLoadedScope(

                        String(yearId)

                        + ':'

                        + String(semesterId)

                    );

                }`

);


replace(

    f,

    /setTreeLoading\(true\);/,

    `setTreeLoading(true);

        setLoadedScope('');`

);


span(

    f,

    '    const filteredNodes =',

    '    const writable =',

    String.raw`    const facet = useCascadingFilters(

        filters,

        setFilters,

        [

            {

                key: 'category',

                label: 'Category',

                all: '',

                options: categoryOptions

            },

            {

                key: 'status',

                label: 'Course Status',

                all: 'all',

                options: [

                    option('all', 'All Courses'),

                    option('active', 'Active'),

                    option('archived', 'Archived')

                ]

            },

            {

                key: 'assignments',

                label: 'Instructor Assignments',

                all: 'all',

                options: [

                    option('all', 'All Courses'),

                    option('with', 'With Instructors'),

                    option('without', 'Without Instructors')

                ]

            }

        ],

        q => filterCourseTree(nodes, {

            ...q,

            predicate: course =>

                (

                    q.status === 'all'

                    || (

                        q.status === 'active'

                            ? course.active

                            : !course.active

                    )

                )

                &&

                (

                    q.assignments === 'all'

                    || (

                        q.assignments === 'with'

                            ? Number(course.assignmentcount || 0) > 0

                            : Number(course.assignmentcount || 0) === 0

                    )

                )

        }),

        !treeLoading

        && !academicLoading

        && !academicError

        && !error

        && !busy

        && loadedScope === (

            String(yearId)

            + ':'

            + String(semesterId)

        ),

        updateFilter

    );


    const filteredNodes = facet.result;


    const controls = [

        ...facet.controls,

        {

            key: 'sort',

            label: 'Sort Within Categories',

            options: sortOptions,

            value: filters.sort,

            onChange: value => updateFilter('sort', value)

        }

    ];


`

);


replace(

    f,

    /onReset=\{\(\) =>\s*setFilters\(\{\s*\.\.\.DEFAULT_FILTERS\s*\}\)\s*\}/,

    `onReset={() => setFilters({

        ...DEFAULT_FILTERS,

        status: 'all'

    })}`

);


// ==================================================
// ASSIGNED INSTRUCTORS PAGE
// ==================================================
//
// Role, Department, School, Assignment Status and
// Course Availability are all interdependent.


f = 'react/pages/AssignedInstructors.jsx';

addImport(f);


span(

    f,

    '    const filtered = sortedRows(',

    '    const columns =',

    String.raw`    const facet = useCascadingFilters(

        query,

        setQuery,

        [

            {

                key: 'type',

                label: 'Role',

                all: '',

                options: r => optionsFor(

                    r,

                    'stafflabel',

                    'All Roles'

                )

            },

            {

                key: 'department',

                label: 'Department',

                all: '',

                options: r => optionsFor(

                    r,

                    'department',

                    'All Departments'

                )

            },

            {

                key: 'school',

                label: 'Branch / School',

                all: '',

                options: r => optionsFor(

                    r,

                    'school',

                    'All Branches / Schools'

                )

            },

            {

                key: 'assignmentstatus',

                label: 'Assignment Status',

                all: 'all',

                options: [

                    option('all', 'All Assignments'),

                    option('active', 'Active'),

                    option('unassigned', 'Unassigned')

                ]

            },

            {

                key: 'availability',

                label: 'Course Availability',

                all: 'all',

                options: [

                    option('all', 'All Courses'),

                    option('existing', 'Available'),

                    option('missing', 'Missing Course')

                ]

            }

        ],

        q => dataRows.filter(row =>

            matchesSearch(

                q.search,

                row.name,

                row.designation,

                row.stafflabel,

                row.department,

                row.school,

                row.fullname,

                row.shortname,

                row.overview

            )

            && equalsFilter(row.stafflabel, q.type)

            && equalsFilter(row.department, q.department)

            && equalsFilter(row.school, q.school)

            && (

                q.assignmentstatus === 'all'

                || row.assignmentstatus === q.assignmentstatus

            )

            && (

                q.availability === 'all'

                || (

                    q.availability === 'missing'

                        ? row.courseexists === false

                        : row.courseexists !== false

                )

            )

        ),

        !loading

        && !error

        && !busy

        && Number(course?.id) === Number(id)

    );


    const filtered = sortedRows(

        facet.result,

        query.sort,

        query.direction

    );


    const paged = pageRows(

        filtered,

        facet.query.page,

        query.pagesize

    );


    const filters = facet.controls;


`

);


replace(

    f,

    /onReset=\{\(\) =>\s*setQuery\(\{\s*\.\.\.DEFAULT_QUERY\s*\}\)\s*\}/,

    `onReset={() => setQuery({

        ...DEFAULT_QUERY,

        assignmentstatus: 'all'

    })}`

);


// ==================================================
// EXISTING COURSE MIGRATION
// ==================================================
//
// Category and Import Status depend on each other.
// Search also changes both available option lists.
//
// Existing import eligibility and selected groups
// remain untouched.


f = 'react/pages/ExistingCourseImport.jsx';

addImport(f);


span(

    f,

    '    const filtered = useMemo(',

    '    const eligible =',

    String.raw`    const facet = useCascadingFilters(

        query,

        setQuery,

        [

            {

                key: 'category',

                label: 'Category',

                all: '',

                options: r => optionsFor(

                    r,

                    'categorypath',

                    'All Categories'

                )

            },

            {

                key: 'status',

                label: 'Import Status',

                all: 'all',

                options: [

                    option('all', 'All Groups'),

                    ...Object.entries(labels).map(

                        ([value, label]) => option(value, label)

                    )

                ]

            }

        ],

        q => displayed.filter(group =>

            equalsFilter(

                group.categorypath,

                q.category

            )

            && (

                q.status === 'all'

                || group.status === q.status

            )

            && matchesSearch(

                q.search,

                group.fullname,

                group.categorypath,

                group.overview,

                ...group.sources.flatMap(source => [

                    source.shortname,

                    source.overview,

                    ...source.instructors.map(

                        instructor => instructor.name

                    )

                ]),

                ...group.issues,

                ...group.warnings

            )

        ),

        scanned && !busy

    );


    const filtered = sortedRows(

        facet.result,

        query.sort,

        query.direction

    );


    const paged = pageRows(

        filtered,

        facet.query.page,

        query.pagesize

    );


`

);


span(

    f,

    '    const filters = [',

    '    async function scan()',

    '    const filters = facet.controls;\n\n'

);


// ==================================================
// BULK UPLOAD
// ==================================================
//
// Record Status, Category, Image Status and
// Overview Status are all interdependent.
//
// Filtering affects display only, not the actual
// import eligibility or downloaded reports.


f = 'react/pages/BulkUpload.jsx';

addImport(f);


span(

    f,

    '    const filtered = sortedRows(',

    '    const columns =',

    String.raw`    const facet = useCascadingFilters(

        query,

        setQuery,

        [

            {

                key: 'status',

                label: 'Record Status',

                all: '',

                options: [

                    option('', 'All Records'),

                    ...availableStatuses.map(

                        status => option(

                            status,

                            statuses[status].label

                        )

                    )

                ]

            },

            {

                key: 'category',

                label: 'Category',

                all: '',

                options: r => optionsFor(

                    r,

                    'categorylabel',

                    'All Categories'

                )

            },

            {

                key: 'image',

                label: 'Image Status',

                all: '',

                options: r => optionsFor(

                    r,

                    'imagestatus',

                    'All Images'

                )

            },

            {

                key: 'overview',

                label: 'Overview Status',

                all: '',

                options: r => optionsFor(

                    r,

                    'overviewstatus',

                    'All Overviews'

                )

            }

        ],

        q => dataRows.filter(row =>

            matchesSearch(

                q.search,

                row.row,

                row.fullname,

                row.overview,

                row.categorylabel,

                row.imagename,

                row.imagestatus,

                row.overviewstatus,

                row.overviewerror,

                row.status,

                row.message

            )

            && equalsFilter(row.status, q.status)

            && equalsFilter(row.categorylabel, q.category)

            && equalsFilter(row.imagestatus, q.image)

            && equalsFilter(row.overviewstatus, q.overview)

        )

    );


    const filtered = sortedRows(

        facet.result,

        query.sort,

        query.direction

    );


    const paged = pageRows(

        filtered,

        facet.query.page,

        query.pagesize

    );


    const filters = facet.controls;


`

);


// ==================================================
// ACADEMIC YEAR ROLLOVER REPORT
// ==================================================
//
// Copy Status options respond to the search results.


f = 'react/pages/AcademicRollover.jsx';

addImport(f);


span(

    f,

    '    const filtered=useMemo(',

    '    return <div className="card lfm-staff-panel lfm-rollover-report">',

    String.raw`    const facet = useCascadingFilters(

        q,

        setQ,

        [

            {

                key: 'status',

                label: 'Copy Status',

                all: 'all',

                options: [

                    option('all', 'All Statuses'),

                    ...[

                        'ready',

                        'pending',

                        'copied',

                        'existing',

                        'blocked'

                    ].map(v => option(v, labels[v]))

                ]

            }

        ],

        state => rows.filter(r =>

            (

                state.status === 'all'

                || r.status === state.status

            )

            && matchesSearch(

                state.search,

                r.fullname,

                r.sourcepath,

                r.targetpath,

                r.message

            )

        )

    );


    const filtered = sortedRows(

        facet.result,

        q.sort,

        q.direction

    );


    const paged = pageRows(

        filtered,

        facet.query.page,

        q.pagesize

    );


`

);


replace(

    f,

    /filters=\{\[\{key:'status',label:'Copy Status',[^\n]+?\}\]\}/,

    'filters={facet.controls}'

);


// ==================================================
// BACKUP ORIGINAL FILES
// ==================================================
//
// No files are written until all transformations
// have successfully passed source checks.


const backup = path.join(

    root,

    '..',

    'facultymanager-before-cascading-' + Date.now()

);


for (const [file] of edits) {

    const src = path.join(root, file);

    const dest = path.join(backup, file);


    if (fs.existsSync(src)) {

        fs.mkdirSync(

            path.dirname(dest),

            { recursive: true }

        );

        fs.copyFileSync(src, dest);

    }

}


// ==================================================
// WRITE COMPLETE REPLACEMENT FILES
// ==================================================


for (const [file, text] of edits) {

    const dest = path.join(root, file);


    fs.mkdirSync(

        path.dirname(dest),

        { recursive: true }

    );


    fs.writeFileSync(

        dest,

        text,

        'utf8'

    );


    console.log('Replaced: ' + file);

}


console.log(

    'Backup: ' + backup

    + '\nUpdated ' + edits.size + ' files.'

);