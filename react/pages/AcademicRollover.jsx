import React, { useEffect, useRef, useState } from 'react';

import {
    Copy,
    CalendarDays,
    Download,
    RefreshCw,
    Lock,
    Play
} from 'lucide-react';

import Breadcrumb from '../components/Breadcrumb';
import ActionDialog from '../components/ActionDialog';

import {
    TableControls,
    SortableHeader,
    Pagination
} from '../components/TableControls';

import {
    matchesSearch,
    optionsFor,
    option,
    pageRows,
    sortedRows
} from '../utils/listTools';

import {
    useCascadingFilters
} from '../utils/useCascadingFilters.js';

import { cataloguePath } from '../utils/catalogueRoutes';
import { navigate } from '../utils/navigation';

import './AcademicRollover.css';


const TITLE = 'Course Copy & Academic Year Rollover';

const labels = {
    current: 'Current',
    locked: 'Locked',
    upcoming: 'Upcoming',
    unavailable: 'Unavailable',
    ready: 'Ready to copy',
    existing: 'Already exists',
    blocked: 'Needs attention',
    pending: 'Queued',
    copied: 'Copied',
    complete: 'Complete'
};

const defaults = {
    search: '',
    category: '',
    status: 'all',
    sort: 'fullname',
    direction: 'asc',
    page: 0,
    pagesize: 20
};

const date = value =>
    value
        ? new Date(Number(value) * 1000).toLocaleString()
        : '—';

const number = value => Number(value) || 0;

const key = value => value ? String(value) : '';


// ==================================================
// CSV REPORT
// ==================================================

function csvCell(value) {

    let text = String(value ?? '');

    if (
        /^\s*[=+\-@＝＋－＠]/.test(text)
        || /^[\t\r\n]/.test(text)
    ) {
        text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';

}


function downloadReport(rows, source, target) {

    const data = [

        [
            'source',
            'destination',
            'course',
            'sourcecategory',
            'destinationcategory',
            'status',
            'details'
        ],

        ...rows.map(row => [

            source,
            target,
            row.fullname,
            row.sourcepath,
            row.targetpath,
            labels[row.status] || row.status,
            row.message

        ])

    ];


    const url = URL.createObjectURL(

        new Blob(

            [
                '\uFEFF',

                data.map(
                    row => row.map(csvCell).join(',')
                ).join('\r\n')
            ],

            {
                type: 'text/csv;charset=utf-8'
            }

        )

    );


    const a = document.createElement('a');

    a.href = url;

    a.download = 'learningplex-course-copy-report.csv';

    document.body.appendChild(a);

    a.click();

    a.remove();

    setTimeout(
        () => URL.revokeObjectURL(url),
        1000
    );

}


// ==================================================
// SHARED CASCADING REPORT FILTERS
// ==================================================

function useReport(rows) {

    const [q, setQ] = useState({ ...defaults });


    const update = patch =>

        setQ(old => ({

            ...old,
            ...patch,
            page: 0

        }));


    const facet = useCascadingFilters(

        q,

        setQ,

        [

            {
                key: 'category',

                label: 'Source Category',

                all: '',

                options: rows => optionsFor(

                    rows,

                    'sourcepath',

                    'All Categories'

                )
            },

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

                    ].map(value => option(

                        value,

                        labels[value]

                    ))

                ]
            }

        ],

        filters => rows.filter(row =>

            (

                !filters.category

                || row.sourcepath === filters.category

            )

            &&

            (

                filters.status === 'all'

                || row.status === filters.status

            )

            && matchesSearch(

                filters.search,

                row.fullname,

                row.sourcepath,

                row.targetpath,

                row.message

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


    return {

        q,

        setQ,

        update,

        filters: facet.controls,

        filtered,

        paged

    };

}


// ==================================================
// SHARED COPY REPORT TABLE
// ==================================================

function Report({

    rows,

    source,

    target,

    busy = false,

    manual

}) {

    const {

        q,

        setQ,

        update,

        filters,

        filtered,

        paged

    } = useReport(rows);


    const columns = [

        ['Course', 'fullname'],

        ['Source Category', 'sourcepath'],

        ['Destination Category', 'targetpath'],

        ['Status', 'status']

    ];


    return (

        <section className="card lfm-staff-panel lfm-rollover-report">

            <div className="card-body lfm-table-toolbar">

                <div>

                    <h2 className="lfm-section-title">

                        {manual
                            ? 'Copy Preview & Results'
                            : 'Rollover Copy Report'
                        }

                    </h2>

                    <p className="small text-muted mb-0">

                        {source} → {target}

                        {' · '}

                        {filtered.length} of {rows.length} courses

                    </p>

                </div>


                <button

                    type="button"

                    className="btn btn-outline-secondary lfm-inline-button"

                    disabled={busy}

                    onClick={() =>
                        downloadReport(rows, source, target)
                    }

                >

                    <Download size={16} />

                    Download Report

                </button>

            </div>


            <TableControls

                search={q.search}

                onSearch={search => update({ search })}

                placeholder="Search courses or category paths..."

                filters={filters}

                pageSize={q.pagesize}

                onPageSize={pagesize => update({ pagesize })}

                onReset={() => setQ({ ...defaults })}

                disabled={busy}

            />


            {manual && (

                <div className="lfm-copy-actions">

                    <button

                        type="button"

                        className="btn btn-outline-secondary"

                        disabled={busy || manual.dirty}

                        onClick={() =>
                            manual.selectMatching(filtered)
                        }

                    >

                        Select All Matching Ready

                    </button>


                    <button

                        type="button"

                        className="btn btn-outline-secondary"

                        disabled={busy}

                        onClick={manual.clear}

                    >

                        Clear Selection

                    </button>


                    <span>

                        {manual.selected.size} selected

                        {' · '}

                        {filtered.filter(row =>

                            manual.selected.has(
                                Number(row.sourceid)
                            )

                        ).length}

                        {' '}visible in filters

                    </span>

                </div>

            )}


            <div className="table-responsive">

                <table className="table table-hover align-middle mb-0 lfm-staff-table lfm-copy-table">

                    <thead>

                        <tr>

                            {manual && (

                                <th scope="col">

                                    Select

                                </th>

                            )}


                            {columns.map(([label, field]) => (

                                <SortableHeader

                                    key={field}

                                    label={label}

                                    field={field}

                                    sortKey={q.sort}

                                    direction={q.direction}

                                    onSort={(sort, direction) =>

                                        update({
                                            sort,
                                            direction
                                        })

                                    }

                                />

                            ))}


                            <th scope="col">

                                Details

                            </th>

                        </tr>

                    </thead>


                    <tbody>

                        {paged.rows.map(row => (

                            <tr key={row.sourceid}>

                                {/* Instructor-free catalogue copying. */}

                                {manual && (

                                    <td>

                                        <input

                                            type="checkbox"

                                            className="form-check-input"

                                            aria-label={`Select ${row.fullname}`}

                                            checked={

                                                manual.selected.has(
                                                    Number(row.sourceid)
                                                )

                                            }

                                            disabled={

                                                busy

                                                || manual.dirty

                                                || row.status !== 'ready'

                                            }

                                            onChange={event =>

                                                manual.toggle(

                                                    Number(row.sourceid),

                                                    event.target.checked

                                                )

                                            }

                                        />

                                    </td>

                                )}


                                <td>

                                    <strong>

                                        {row.fullname}

                                    </strong>

                                </td>


                                <td>

                                    {row.sourcepath || '—'}

                                </td>


                                {/* =============================
                                    UNRESTRICTED CATEGORY MAPPING

                                    Every category within the
                                    destination semester is shown.

                                    No source category filtering.
                                ============================= */}

                                <td>

                                    {manual && row.status !== 'copied' ? (

                                        <>

                                            <select

                                                className="form-select lfm-copy-category"

                                                aria-label={`Destination category for ${row.fullname}`}

                                                title={

                                                    manual.categories.find(

                                                        category =>

                                                            Number(category.id)

                                                            === Number(

                                                                manual.overrides[row.sourceid]

                                                                ?? row.targetcategory

                                                            )

                                                    )?.path

                                                    || 'Select a destination category'

                                                }

                                                disabled={busy}

                                                value={key(

                                                    manual.overrides[row.sourceid]

                                                    ?? row.targetcategory

                                                )}

                                                onChange={event =>

                                                    manual.map(

                                                        Number(row.sourceid),

                                                        Number(event.target.value)

                                                    )

                                                }

                                            >

                                                <option value="">

                                                    Use Automatic Mapping

                                                </option>


                                                {manual.categories.map(category => (

                                                    <option

                                                        key={category.id}

                                                        value={category.id}

                                                    >

                                                        {category.path}

                                                    </option>

                                                ))}

                                            </select>


                                            {manual.validatingId

                                                === Number(row.sourceid)

                                                && (

                                                    <div

                                                        className="small text-muted mt-2"

                                                        role="status"

                                                    >

                                                        <span

                                                            className="spinner-border spinner-border-sm me-2"

                                                            aria-hidden="true"

                                                        />

                                                        Validating category...

                                                    </div>

                                                )

                                            }


                                            {row.targetpath

                                                && manual.validatingId

                                                    !== Number(row.sourceid)

                                                && (

                                                    <div className="small text-muted mt-2">

                                                        {row.targetpath}

                                                    </div>

                                                )

                                            }

                                        </>

                                    ) : (

                                        row.targetpath || '—'

                                    )}

                                </td>


                                <td className={

                                    row.status === 'blocked'

                                        ? 'text-danger'

                                        : row.status === 'copied'

                                            || row.status === 'ready'

                                            ? 'text-success'

                                            : 'text-muted'

                                }>

                                    {manual?.validatingId

                                        === Number(row.sourceid)

                                        ? 'Validating...'

                                        : labels[row.status] || row.status

                                    }

                                </td>


                                <td>

                                    {row.message}

                                </td>

                            </tr>

                        ))}


                        {!paged.rows.length && (

                            <tr>

                                <td

                                    colSpan={manual ? 6 : 5}

                                    className="lfm-empty"

                                >

                                    No matching courses.

                                </td>

                            </tr>

                        )}

                    </tbody>

                </table>

            </div>


            <Pagination

                page={paged.page}

                pageSize={q.pagesize}

                total={filtered.length}

                noun="courses"

                disabled={busy}

                onPage={page =>

                    setQ(old => ({

                        ...old,

                        page

                    }))

                }

            />

        </section>

    );

}


// ==================================================
// SOURCE AND DESTINATION ACADEMIC SELECTORS
// ==================================================

function Scope({

    title,

    years,

    year,

    semester,

    onYear,

    onSemester,

    busy

}) {

    const selectedYear = years.find(

        item => key(item.id) === year

    );


    return (

        <div className="lfm-copy-scope">

            <h3 className="h6">

                {title}

            </h3>


            <label className="lfm-form-field">

                Academic Year

                <select

                    className="form-select"

                    value={year}

                    disabled={busy}

                    onChange={event =>
                        onYear(event.target.value)
                    }

                >

                    <option value="">

                        Select Academic Year

                    </option>


                    {years.map(item => (

                        <option

                            key={item.id}

                            value={item.id}

                        >

                            {item.name}

                            {' — '}

                            {labels[item.status] || item.status}

                        </option>

                    ))}

                </select>

            </label>


            <label className="lfm-form-field">

                Semester

                <select

                    className="form-select"

                    value={semester}

                    disabled={busy || !selectedYear}

                    onChange={event =>
                        onSemester(event.target.value)
                    }

                >

                    <option value="">

                        Select Semester

                    </option>


                    {(selectedYear?.semesters || []).map(item => (

                        <option

                            key={item.id}

                            value={item.id}

                        >

                            {item.name}

                            {item.iscurrent ? ' — Current' : ''}

                        </option>

                    ))}

                </select>

            </label>

        </div>

    );

}


// ==================================================
// MANUAL COURSE COPY
// ==================================================

function ManualCopy({

    api,

    data,

    initialYearId,

    initialSemesterId,

    busy,

    setBusy

}) {

    const years = data.years.filter(

        year =>

            year.validyear

            && year.status !== 'unavailable'

    );


    const writable = years.filter(

        year => year.cataloguewritable

    );


    const initial =

        years.find(

            year => key(year.id) === key(initialYearId)

        )

        || years.find(

            year =>

                number(year.id)

                === number(data.currentyearid)

        );


    const initialSemester =

        initial?.semesters.find(

            semester =>

                key(semester.id)

                === key(initialSemesterId)

        )

        || initial?.semesters.find(

            semester =>

                number(semester.id)

                === number(data.currentsemesterid)

        )

        || initial?.semesters[0];


    const destination = initial?.cataloguewritable

        ? initial

        : writable.find(

            year =>

                number(year.id)

                === number(data.currentyearid)

        ) || writable[0];


    // ==============================================
    // ACADEMIC SELECTION STATE
    // ==============================================

    const [sy, setSy] = useState(

        key(initial?.id)

    );

    const [ss, setSs] = useState(

        key(initialSemester?.id)

    );

    const [ty, setTy] = useState(

        key(destination?.id)

    );

    const [ts, setTs] = useState(

        key(destination?.semesters.find(

            semester =>

                key(semester.id)

                !== key(initialSemester?.id)

        )?.id)

    );


    // ==============================================
    // COPY PREVIEW STATE
    // ==============================================

    const [rows, setRows] = useState([]);

    const [categories, setCategories] = useState([]);

    const [overrides, setOverrides] = useState({});

    const [selected, setSelected] = useState(new Set());

    const [previewed, setPreviewed] = useState(false);

    const [dirty, setDirty] = useState(false);

    const [dialog, setDialog] = useState('');

    const [error, setError] = useState('');

    const [progress, setProgress] = useState('');

    const [validatingId, setValidatingId] = useState(0);


    // Prevent overlapping preview or copy requests.

    const requestLock = useRef(false);


    const sourceYear = years.find(

        year => key(year.id) === sy

    );


    const targetYear = writable.find(

        year => key(year.id) === ty

    );


    const source =

        `${sourceYear?.name || ''} / ${

            sourceYear?.semesters.find(

                semester => key(semester.id) === ss

            )?.name || ''

        }`;


    const target =

        `${targetYear?.name || ''} / ${

            targetYear?.semesters.find(

                semester => key(semester.id) === ts

            )?.name || ''

        }`;


    const valid = Boolean(

        sourceYear?.semesters.some(

            semester => key(semester.id) === ss

        )

        && targetYear?.semesters.some(

            semester => key(semester.id) === ts

        )

        && ss !== ts

    );


    const params = {

        sourceyear: number(sy),

        sourcesemester: number(ss),

        targetyear: number(ty),

        targetsemester: number(ts)

    };


    // ==============================================
    // RESET PREVIEW
    // ==============================================

    function reset() {

        setRows([]);

        setCategories([]);

        setOverrides({});

        setSelected(new Set());

        setPreviewed(false);

        setDirty(false);

        setError('');

        setProgress('');

        setValidatingId(0);

        setDialog('');

    }


    function changeYear(value, sourceSide) {

        if (busy || requestLock.current) return;

        reset();

        if (sourceSide) {

            setSy(value);

            setSs('');

        } else {

            setTy(value);

            setTs('');

        }

    }


    function changeSemester(value, sourceSide) {

        if (busy || requestLock.current) return;

        reset();

        if (sourceSide) {

            setSs(value);

        } else {

            setTs(value);

        }

    }


    // ==============================================
    // AUTOMATIC PREVIEW VALIDATION
    // ==============================================
    //
    // This function is called when:
    //
    // 1. Preview Copy is clicked.
    // 2. A destination category is changed.
    // 3. Automatic mapping is selected.
    // 4. A failed preview is retried.
    //
    // No manual recheck is required after
    // selecting a destination category.
    // ==============================================

    async function preview(

        nextOverrides = overrides,

        changedId = 0

    ) {

        if (

            !valid

            || busy

            || requestLock.current

        ) {

            return;

        }


        requestLock.current = true;

        setBusy(true);

        setDirty(true);

        setError('');

        setValidatingId(changedId);


        try {

            // Send every manually selected destination
            // category, without restricting it to the
            // original source category.

            const mappings = Object.entries(nextOverrides)

                .filter(([, value]) => Number(value) > 0)

                .map(([id, value]) => ({

                    sourceid: Number(id),

                    targetcategory: Number(value)

                }));


            const response = await api(

                'cataloguecopypreview',

                {

                    ...params,

                    mappings

                }

            );


            // Preserve completed copy results when
            // the same destination still exists.

            const completed = new Map(

                rows.filter(

                    row => row.status === 'copied'

                ).map(

                    row => [

                        Number(row.sourceid),

                        row

                    ]

                )

            );


            const updatedRows = response.rows.map(row => {

                const previous = completed.get(

                    Number(row.sourceid)

                );


                if (

                    previous

                    && row.status === 'existing'

                    && Number(previous.targetid)

                        === Number(row.targetid)

                    && Number(previous.targetcategory)

                        === Number(row.targetcategory)

                ) {

                    return previous;

                }


                return row;

            });


            // All destination categories are retained.
            // Do not filter them by the source school,
            // department, programme or semester number.

            setCategories(response.categories || []);

            setRows(updatedRows);


            // Retain manual overrides only.

            setOverrides(

                Object.fromEntries(

                    Object.entries(nextOverrides)

                        .filter(

                            ([, value]) => Number(value) > 0

                        )

                )

            );


            // Preserve existing valid selections.
            //
            // Newly validated courses become selectable.
            // They are not automatically selected when
            // their destination changes.

            setSelected(old => new Set(

                updatedRows

                    .filter(row =>

                        row.status === 'ready'

                        && (

                            !previewed

                            || (

                                old.has(Number(row.sourceid))

                                && Number(row.sourceid)

                                    !== changedId

                            )

                        )

                    )

                    .map(row => Number(row.sourceid))

            ));


            setPreviewed(true);

            setDirty(false);


        } catch (e) {

            setError(

                e.message || 'Unable to validate the destination category.'

            );

            setDirty(true);


        } finally {

            setValidatingId(0);

            setBusy(false);

            requestLock.current = false;

        }

    }


    // ==============================================
    // AUTOMATIC DESTINATION CATEGORY MAPPING
    // ==============================================

    async function changeMapping(id, value) {

        if (

            busy

            || requestLock.current

            || !valid

        ) {

            return;

        }


        const nextOverrides = {

            ...overrides,

            [id]: Number(value)

        };


        // Update the selected category immediately.

        setOverrides(nextOverrides);

        setDirty(true);


        // The changed course must be reviewed before
        // copying it to its newly selected destination.

        setSelected(old => {

            const next = new Set(old);

            next.delete(Number(id));

            return next;

        });


        // Automatically validate the new mapping.
        // The checkbox becomes available when the
        // server returns Ready to copy.

        await preview(

            nextOverrides,

            Number(id)

        );

    }


    // ==============================================
    // COURSE SELECTION
    // ==============================================

    const chosen = rows.filter(row =>

        row.status === 'ready'

        && selected.has(Number(row.sourceid))

    );


    function toggle(id, checked) {

        if (

            busy

            || dirty

            || requestLock.current

        ) {

            return;

        }


        const row = rows.find(

            item =>

                Number(item.sourceid) === Number(id)

        );


        if (!row || row.status !== 'ready') {

            return;

        }


        setSelected(old => {

            const next = new Set(old);

            if (checked) {

                next.add(Number(id));

            } else {

                next.delete(Number(id));

            }

            return next;

        });

    }


    // ==============================================
    // COPY SELECTED COURSES
    // ==============================================
    //
    // Process courses in batches of 50.
    // Each batch is independently validated
    // by the backend.
    // ==============================================

    async function copy() {

        if (

            busy

            || dirty

            || !valid

            || !chosen.length

            || requestLock.current

        ) {

            return;

        }


        requestLock.current = true;

        setBusy(true);

        setError('');

        let done = 0;


        try {

            for (

                let i = 0;

                i < chosen.length;

                i += 50

            ) {

                const batch = chosen

                    .slice(i, i + 50)

                    .map(row => ({

                        sourceid:

                            Number(row.sourceid),

                        targetcategory:

                            Number(row.targetcategory),

                        fingerprint:

                            row.fingerprint

                    }));


                setProgress(

                    `Processing ${done + 1}–${done + batch.length} of ${chosen.length} courses...`

                );


                const response = await api(

                    'cataloguecopy',

                    {

                        ...params,

                        rows: batch

                    }

                );


                const results = new Map(

                    response.rows.map(row => [

                        Number(row.sourceid),

                        row

                    ])

                );


                setRows(old => old.map(

                    row =>

                        results.get(Number(row.sourceid))

                        || row

                ));


                setSelected(old => new Set(

                    [...old].filter(

                        id => !results.has(Number(id))

                    )

                ));


                done += batch.length;

            }


            setDialog('complete');


        } catch (e) {

            setError(

                `${e.message} Earlier successful batches are retained. Preview again before retrying.`

            );

            setDirty(true);

            setDialog('');


        } finally {

            setBusy(false);

            setProgress('');

            requestLock.current = false;

        }

    }


    // ==============================================
    // MANUAL TABLE PROPERTIES
    // ==============================================

    const manual = {

        selected,

        overrides,

        categories,

        dirty,

        validatingId,

        toggle,

        map: changeMapping,


        clear: () => {

            setSelected(new Set());

        },


        selectMatching: list => {

            if (busy || dirty || requestLock.current) {

                return;

            }

            setSelected(old => new Set([

                ...old,

                ...list

                    .filter(row => row.status === 'ready')

                    .map(row => Number(row.sourceid))

            ]));

        }

    };


    // ==============================================
    // MANUAL COPY INTERFACE
    // ==============================================

    return (

        <>

            <section className="lfm-assignment-panel">

                <div className="lfm-academic-heading">

                    <div className="lfm-academic-icon">

                        <Copy size={25} />

                    </div>

                    <div>

                        <h2>

                            Manual Course Copy

                        </h2>

                        <p>

                            Copy active catalogue entries between
                            semesters or academic years without
                            changing academic-year settings.

                        </p>

                    </div>

                </div>


                <div className="lfm-copy-scopes">

                    <Scope

                        title="Copy from"

                        years={years}

                        year={sy}

                        semester={ss}

                        busy={busy}

                        onYear={value =>

                            changeYear(value, true)

                        }

                        onSemester={value =>

                            changeSemester(value, true)

                        }

                    />


                    <Scope

                        title="Copy to"

                        years={writable}

                        year={ty}

                        semester={ts}

                        busy={busy}

                        onYear={value =>

                            changeYear(value, false)

                        }

                        onSemester={value =>

                            changeSemester(value, false)

                        }

                    />

                </div>


                <p className="small text-muted mt-3">

                    Names, overviews and PNG images are copied.

                    Existing catalogue entries are skipped.

                    Actual courses, instructors, enrolments,

                    activities and grades are not copied.

                </p>


                <div className="alert alert-info">

                    <strong>

                        Flexible Category Mapping

                    </strong>

                    <p className="mb-0 mt-1">

                        You may select any existing destination

                        category within the selected semester,

                        including a different school, department,

                        programme or semester category.

                        The mapping is validated automatically

                        when you change it.

                    </p>

                </div>


                {ss && ss === ts && (

                    <div className="alert alert-warning">

                        Choose a different destination semester.

                    </div>

                )}


                {error && (

                    <div

                        className="alert alert-danger"

                        role="alert"

                    >

                        {error}

                    </div>

                )}


                <button

                    type="button"

                    className="btn btn-primary lfm-inline-button"

                    disabled={!valid || busy}

                    onClick={() => preview()}

                >

                    <RefreshCw size={16} />

                    {busy

                        ? 'Processing...'

                        : previewed

                            ? 'Refresh Preview'

                            : 'Preview Copy'

                    }

                </button>

            </section>


            {/* ======================================
                PREVIEW AND COPY RESULTS
            ====================================== */}

            {previewed && (

                <>

                    <div className="lfm-rollover-metrics">

                        {[

                            'ready',

                            'copied',

                            'existing',

                            'blocked'

                        ].map(status => (

                            <div key={status}>

                                <strong>

                                    {rows.filter(

                                        row => row.status === status

                                    ).length}

                                </strong>

                                <span>

                                    {labels[status]}

                                </span>

                            </div>

                        ))}

                    </div>


                    {validatingId > 0 && (

                        <div

                            className="alert alert-info"

                            role="status"

                        >

                            <span

                                className="spinner-border spinner-border-sm me-2"

                                aria-hidden="true"

                            />

                            Validating the selected destination

                            category. Course selection will become

                            available after successful validation.

                        </div>

                    )}


                    {dirty && !busy && (

                        <div className="alert alert-warning">

                            The preview could not be validated.

                            Click Refresh Preview to retry before

                            copying selected courses.

                        </div>

                    )}


                    <Report

                        rows={rows}

                        source={source}

                        target={target}

                        busy={busy}

                        manual={manual}

                    />


                    <div className="lfm-copy-actions">

                        <button

                            type="button"

                            className="btn btn-primary lfm-inline-button"

                            disabled={

                                busy

                                || dirty

                                || !valid

                                || !chosen.length

                            }

                            onClick={() => setDialog('confirm')}

                        >

                            <Copy size={18} />

                            Copy Selected ({chosen.length})

                        </button>


                        <button

                            type="button"

                            className="btn btn-outline-secondary"

                            disabled={busy || !valid}

                            onClick={() => navigate(

                                cataloguePath(

                                    ty,

                                    ts,

                                    false

                                )

                            )}

                        >

                            View Destination Catalogue

                        </button>

                    </div>

                </>

            )}


            {/* ======================================
                COPY CONFIRMATION DIALOG
            ====================================== */}

            {dialog && (

                <ActionDialog

                    title={

                        dialog === 'confirm'

                            ? 'Confirm Course Copy'

                            : 'Course Copy Completed'

                    }

                    busy={busy}

                    busyLabel={progress || 'Copying...'}

                    onClose={() => setDialog('')}

                    onConfirm={

                        dialog === 'confirm'

                            ? copy

                            : undefined

                    }

                    confirmLabel="Confirm Copy"

                >

                    {dialog === 'confirm' ? (

                        <>

                            <p>

                                Copy {chosen.length} selected

                                catalogue entries to

                                {' '}<strong>{target}</strong>?

                            </p>

                            <p className="mb-0">

                                Each course will be copied to its

                                selected destination category.

                                Existing entries will remain

                                unchanged. No actual course or

                                instructor relationship will

                                be created.

                            </p>

                        </>

                    ) : (

                        <>

                            <p>

                                The selected courses have been processed.

                                Review the copy report for the results.

                            </p>

                            <p className="mb-0">

                                Original courses, instructor assignments

                                and current academic settings remain

                                unchanged.

                            </p>

                        </>

                    )}

                </ActionDialog>

            )}

        </>

    );

}


// ==================================================
// AUTOMATIC ACADEMIC YEAR ROLLOVER
// ==================================================
//
// Existing rollover behaviour remains unchanged.
//
// This mode monitors academic-year activation,
// rollover history and pending copy operations.
// ==================================================

function Rollover({

    api,

    data,

    setData,

    busy,

    setBusy

}) {

    const [runid, setRunid] = useState('');

    const [dialog, setDialog] = useState('');

    const [error, setError] = useState('');


    const latest = data.runs?.[0];


    const current = data.years.find(

        year =>

            number(year.id)

            === number(data.currentyearid)

    );


    const viewed = data.runs?.find(

        run => key(run.id) === runid

    ) || latest;


    async function request(action, params = {}) {

        if (busy) return;

        setBusy(true);

        setError('');


        try {

            const response = await api(

                action,

                params

            );


            setData(response);

            setRunid('');


            setDialog(

                action === 'rolloverstatus'

                    ? ''

                    : 'done'

            );


        } catch (e) {

            setError(e.message);

            if (action === 'rolloverstatus') {

                setDialog('error');

            }


        } finally {

            setBusy(false);

        }

    }


    return (

        <>

            {/* ======================================
                CURRENT ACADEMIC YEAR
            ====================================== */}

            <section className="lfm-assignment-panel">

                <div className="lfm-academic-heading">

                    <div className="lfm-academic-icon">

                        <CalendarDays size={25} />

                    </div>

                    <div>

                        <h2>

                            Current Academic Year

                        </h2>

                        <p>

                            {current?.name

                                || 'No valid current academic year configured'

                            }

                        </p>

                    </div>

                </div>


                <div className="lfm-rollover-years">

                    {data.years

                        .slice()

                        .sort(

                            (a, b) =>

                                a.startyear - b.startyear

                        )

                        .map(year => (

                            <div key={year.id}>

                                <strong>

                                    {year.name}

                                </strong>


                                <span className={

                                    year.status === 'current'

                                        ? 'text-success'

                                        : 'text-muted'

                                }>

                                    {year.status === 'locked' && (

                                        <Lock size={14} />

                                    )}

                                    {labels[year.status]

                                        || year.status

                                    }

                                </span>

                            </div>

                        ))

                    }

                </div>


                <p className="small text-muted mt-3 mb-0">

                    Only the current academic year permits

                    instructor assignment and unassignment.

                    Previous academic years remain read-only.

                    Upcoming course catalogues may be

                    prepared in advance.

                </p>


                <p className="small text-muted mt-2 mb-0">

                    Select the current academic year from

                    Site administration → Plugins →

                    Local plugins → Faculty &amp; Course

                    Assignment settings.

                    Saving a new academic year automatically

                    queues rollover.

                </p>


                {latest

                    && latest.status !== 'complete'

                    && (

                        <p className="small text-warning mt-2 mb-0">

                            Finish the current academic year

                            rollover before activating another

                            academic year.

                        </p>

                    )

                }

            </section>


            {/* ======================================
                EXISTING ROLLOVER HISTORY
            ====================================== */}

            <section className="lfm-assignment-panel">

                <div className="lfm-assignment-toolbar">

                    <div>

                        <h2>

                            Academic Year Rollover History

                        </h2>

                        <p>

                            Recorded outcomes are retained so

                            retries do not duplicate copied

                            catalogue courses.

                        </p>

                    </div>


                    <button

                        type="button"

                        className="btn btn-outline-secondary lfm-inline-button"

                        disabled={busy}

                        onClick={() =>

                            request('rolloverstatus')

                        }

                    >

                        <RefreshCw size={16} />

                        Refresh Status

                    </button>

                </div>


                {viewed ? (

                    <>

                        <div className="lfm-form-field">

                            <label htmlFor="lfm-rollover-run">

                                View Rollover Report for

                            </label>

                            <select

                                id="lfm-rollover-run"

                                className="form-select"

                                disabled={busy}

                                value={key(viewed.id)}

                                onChange={event =>

                                    setRunid(event.target.value)

                                }

                            >

                                {data.runs.map(run => (

                                    <option

                                        key={run.id}

                                        value={run.id}

                                    >

                                        {run.targetname}

                                    </option>

                                ))}

                            </select>

                        </div>


                        <div className="lfm-rollover-metrics mt-3">

                            {[

                                'copied',

                                'existing',

                                'pending',

                                'blocked'

                            ].map(status => (

                                <div key={status}>

                                    <strong>

                                        {viewed.counts?.[status] || 0}

                                    </strong>

                                    <span>

                                        {labels[status]}

                                    </span>

                                </div>

                            ))}

                        </div>


                        <p className="small text-muted mt-3">

                            {labels[viewed.status]

                                || viewed.status

                            }

                            {' · Started '}

                            {date(viewed.timecreated)}

                            {' · Last updated '}

                            {date(viewed.timemodified)}

                        </p>


                        {data.canactivate

                            && viewed.id === latest?.id

                            && (

                                <div className="lfm-page-actions">

                                    {viewed.status === 'pending' && (

                                        <button

                                            type="button"

                                            className="btn btn-primary lfm-inline-button"

                                            disabled={busy}

                                            onClick={() => {

                                                setError('');

                                                setDialog('process');

                                            }}

                                        >

                                            <Play size={16} />

                                            Process Next Batch

                                        </button>

                                    )}


                                    {number(viewed.sourceyear) > 0

                                        && viewed.status !== 'pending'

                                        && (

                                            <button

                                                type="button"

                                                className="btn btn-outline-secondary lfm-inline-button"

                                                disabled={busy}

                                                onClick={() => {

                                                    setError('');

                                                    setDialog('retry');

                                                }}

                                            >

                                                <RefreshCw size={16} />

                                                Retry / Check for New Source Courses

                                            </button>

                                        )

                                    }

                                </div>

                            )

                        }

                    </>

                ) : (

                    <p className="text-muted mb-0">

                        No rollover has been recorded yet.

                    </p>

                )}

            </section>


            {/* ======================================
                ROLLOVER COPY REPORT
            ====================================== */}

            {viewed && (

                <Report

                    key={`run-${viewed.id}`}

                    rows={viewed.rows || []}

                    source={viewed.sourcename}

                    target={viewed.targetname}

                    busy={busy}

                />

            )}


            {/* ======================================
                ROLLOVER ACTION DIALOG
            ====================================== */}

            {dialog && (

                <ActionDialog

                    title={

                        dialog === 'retry'

                            ? 'Confirm Rollover Retry'

                            : dialog === 'process'

                                ? 'Confirm Next Copy Batch'

                                : dialog === 'done'

                                    ? 'Rollover Updated'

                                    : 'Unable to Complete Request'

                    }

                    onClose={() => {

                        setDialog('');

                        setError('');

                    }}

                    onConfirm={

                        dialog === 'retry'

                            ? () => request(

                                'rolloverretry',

                                {

                                    runid: number(viewed.id)

                                }

                            )

                            : dialog === 'process'

                                ? () => request(

                                    'rolloverprocess'

                                )

                                : undefined

                    }

                    confirmLabel={

                        dialog === 'process'

                            ? 'Confirm Copy'

                            : 'Confirm Retry'

                    }

                    busy={busy}

                    error={error}

                >

                    {dialog === 'retry' ? (

                        <p>

                            Retry unresolved records and check

                            for newly registered source courses.

                            Existing destination entries will

                            not be overwritten.

                        </p>

                    ) : dialog === 'process' ? (

                        <p>

                            Process the next batch of queued

                            course catalogue entries now?

                        </p>

                    ) : dialog === 'done' ? (

                        <p>

                            The rollover has been updated.

                            Review the copy report for remaining

                            records.

                        </p>

                    ) : null}

                </ActionDialog>

            )}

        </>

    );

}


// ==================================================
// COMBINED COURSE COPY AND ROLLOVER PAGE
// ==================================================

export default function AcademicRollover({

    api,

    initialYearId = '',

    initialSemesterId = '',

    initialArchived = false

}) {

    const [mode, setMode] = useState('copy');

    const [data, setData] = useState(null);

    const [busy, setBusy] = useState(false);

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState('');

    const [reload, setReload] = useState(0);


    const backPath = cataloguePath(

        initialYearId,

        initialSemesterId,

        initialArchived

    );


    // ==============================================
    // LOAD ACADEMIC CONFIGURATION
    // ==============================================

    useEffect(() => {

        let active = true;

        setLoading(true);

        setError('');


        api('rolloverstatus')

            .then(response => {

                if (active) {

                    setData(response);

                }

            })

            .catch(e => {

                if (active) {

                    setError(e.message);

                }

            })

            .finally(() => {

                if (active) {

                    setLoading(false);

                }

            });


        return () => {

            active = false;

        };

    }, [api, reload]);


    // ==============================================
    // COMBINED PAGE INTERFACE
    // ==============================================

    return (

        <>

            <Breadcrumb

                title={TITLE}

                backPath={backPath}

            />


            <header className="lfm-page-header">

                <h1>

                    {TITLE}

                </h1>

                <p>

                    Copy catalogue courses between academic

                    scopes and monitor automatic academic-year

                    rollover.

                </p>

            </header>


            <div className="lfm-catalogue-page">

                {/* ==================================
                    COMBINED FEATURE MODES
                ================================== */}

                <div

                    className="lfm-copy-actions"

                    role="group"

                    aria-label="Copy mode"

                >

                    <button

                        type="button"

                        className={`btn ${

                            mode === 'copy'

                                ? 'btn-primary'

                                : 'btn-outline-secondary'

                        }`}

                        aria-pressed={mode === 'copy'}

                        disabled={busy}

                        onClick={() => setMode('copy')}

                    >

                        Manual Course Copy

                    </button>


                    <button

                        type="button"

                        className={`btn ${

                            mode === 'rollover'

                                ? 'btn-primary'

                                : 'btn-outline-secondary'

                        }`}

                        aria-pressed={mode === 'rollover'}

                        disabled={busy}

                        onClick={() => setMode('rollover')}

                    >

                        Academic Year Rollover

                    </button>

                </div>


                {/* ==================================
                    LOADING AND ERROR STATES
                ================================== */}

                {loading && (

                    <div

                        className="lfm-loading"

                        role="status"

                    >

                        <span

                            className="spinner-border spinner-border-sm"

                            aria-hidden="true"

                        />

                        Loading academic information...

                    </div>

                )}


                {error && (

                    <div

                        className="alert alert-danger"

                        role="alert"

                    >

                        {error}

                        {' '}

                        <button

                            type="button"

                            className="btn btn-outline-secondary"

                            disabled={busy || loading}

                            onClick={() =>

                                setReload(value => value + 1)

                            }

                        >

                            Reload

                        </button>

                    </div>

                )}


                {/* ==================================
                    MANUAL COPY MODE

                    Keep the component mounted when
                    switching modes to preserve
                    selected courses and mappings.
                ================================== */}

                {!loading && !error && data && (

                    <>

                        <div

                            className="lfm-copy-mode"

                            hidden={mode !== 'copy'}

                        >

                            <ManualCopy

                                api={api}

                                data={data}

                                initialYearId={initialYearId}

                                initialSemesterId={initialSemesterId}

                                busy={busy}

                                setBusy={setBusy}

                            />

                        </div>


                        {/* ==========================
                            AUTOMATIC ROLLOVER MODE
                        ========================== */}

                        <div

                            className="lfm-copy-mode"

                            hidden={mode !== 'rollover'}

                        >

                            <Rollover

                                api={api}

                                data={data}

                                setData={setData}

                                busy={busy}

                                setBusy={setBusy}

                            />

                        </div>

                    </>

                )}


                <div>

                    <button

                        type="button"

                        className="btn btn-outline-secondary"

                        disabled={busy}

                        onClick={() => navigate(backPath)}

                    >

                        Back to Course Catalogue

                    </button>

                </div>

            </div>

        </>

    );

}