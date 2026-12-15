import React, { useEffect, useState } from 'react';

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

const date = v =>
    v ? new Date(Number(v) * 1000).toLocaleString() : '—';

const number = v => Number(v) || 0;

const key = v => v ? String(v) : '';


// ==================================================
// CSV REPORT
// ==================================================

function csvCell(v) {

    let text = String(v ?? '');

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

        ...rows.map(r => [

            source,

            target,

            r.fullname,

            r.sourcepath,

            r.targetpath,

            labels[r.status] || r.status,

            r.message

        ])
    ];

    const url = URL.createObjectURL(

        new Blob(

            [
                '\uFEFF',

                data.map(
                    r => r.map(csvCell).join(',')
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
// SHARED REPORT FILTERS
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
                options: r => optionsFor(
                    r,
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
                    ].map(v => option(v, labels[v]))

                ]
            }

        ],

        f => rows.filter(r =>

            (
                !f.category
                || r.sourcepath === f.category
            )

            &&

            (
                f.status === 'all'
                || r.status === f.status
            )

            && matchesSearch(

                f.search,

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
// SHARED COPY REPORT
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

    const cols = [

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

                        {filtered.filter(
                            r => manual.selected.has(r.sourceid)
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
                                <th scope="col">Select</th>
                            )}

                            {cols.map(([label, field]) => (

                                <SortableHeader

                                    key={field}

                                    label={label}

                                    field={field}

                                    sortKey={q.sort}

                                    direction={q.direction}

                                    onSort={(sort, direction) =>
                                        update({ sort, direction })
                                    }

                                />

                            ))}

                            <th scope="col">Details</th>

                        </tr>

                    </thead>

                    <tbody>

                        {paged.rows.map(r => (

                            <tr key={r.sourceid}>

                                {manual && (

                                    <td>

                                        <input

                                            type="checkbox"

                                            className="form-check-input"

                                            aria-label={`Select ${r.fullname}`}

                                            checked={
                                                manual.selected.has(r.sourceid)
                                            }

                                            disabled={
                                                busy
                                                || manual.dirty
                                                || r.status !== 'ready'
                                            }

                                            onChange={e =>
                                                manual.toggle(
                                                    r.sourceid,
                                                    e.target.checked
                                                )
                                            }

                                        />

                                    </td>

                                )}

                                <td>

                                    <strong>{r.fullname}</strong>

                                </td>

                                <td>{r.sourcepath || '—'}</td>

                                <td>

                                    {manual && r.status !== 'copied' ? (

                                        <select

                                            className="form-select lfm-copy-category"

                                            aria-label={`Destination for ${r.fullname}`}

                                            disabled={busy}

                                            value={key(
                                                manual.overrides[r.sourceid]
                                                ?? r.targetcategory
                                            )}

                                            onChange={e =>
                                                manual.map(
                                                    r.sourceid,
                                                    number(e.target.value)
                                                )
                                            }

                                        >

                                            <option value="">

                                                Automatic / unmapped

                                            </option>

                                            {manual.categories.map(c => (

                                                <option
                                                    key={c.id}
                                                    value={c.id}
                                                >

                                                    {c.path}

                                                </option>

                                            ))}

                                        </select>

                                    ) : (

                                        r.targetpath || '—'

                                    )}

                                </td>

                                <td className={

                                    r.status === 'blocked'

                                        ? 'text-danger'

                                        : r.status === 'copied'

                                            ? 'text-success'

                                            : ''

                                }>

                                    {labels[r.status] || r.status}

                                </td>

                                <td>{r.message}</td>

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
// SOURCE / DESTINATION SELECTORS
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

    const y = years.find(
        x => key(x.id) === year
    );

    return (

        <div className="lfm-copy-scope">

            <h3 className="h6">{title}</h3>

            <label className="lfm-form-field">

                Academic Year

                <select

                    className="form-select"

                    value={year}

                    disabled={busy}

                    onChange={e => onYear(e.target.value)}

                >

                    <option value="">

                        Select Academic Year

                    </option>

                    {years.map(x => (

                        <option key={x.id} value={x.id}>

                            {x.name}

                            {' — '}

                            {labels[x.status] || x.status}

                        </option>

                    ))}

                </select>

            </label>

            <label className="lfm-form-field">

                Semester

                <select

                    className="form-select"

                    value={semester}

                    disabled={busy || !y}

                    onChange={e => onSemester(e.target.value)}

                >

                    <option value="">

                        Select Semester

                    </option>

                    {(y?.semesters || []).map(s => (

                        <option key={s.id} value={s.id}>

                            {s.name}

                            {s.iscurrent ? ' — Current' : ''}

                        </option>

                    ))}

                </select>

            </label>

        </div>

    );
}


// ==================================================
// MANUAL COURSE COPY MODE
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

        y => y.validyear
            && y.status !== 'unavailable'

    );

    const writable = years.filter(
        y => y.cataloguewritable
    );

    const initial =

        years.find(
            y => key(y.id) === key(initialYearId)
        )

        || years.find(
            y => number(y.id) === number(data.currentyearid)
        );

    const initialSem =

        initial?.semesters.find(
            s => key(s.id) === key(initialSemesterId)
        )

        || initial?.semesters.find(
            s => number(s.id) === number(data.currentsemesterid)
        )

        || initial?.semesters[0];

    const dest = initial?.cataloguewritable

        ? initial

        : writable.find(
            y => number(y.id) === number(data.currentyearid)
        ) || writable[0];


    const [sy, setSy] = useState(key(initial?.id));

    const [ss, setSs] = useState(key(initialSem?.id));

    const [ty, setTy] = useState(key(dest?.id));

    const [ts, setTs] = useState(

        key(dest?.semesters.find(

            s => key(s.id) !== key(initialSem?.id)

        )?.id)

    );


    const [rows, setRows] = useState([]);

    const [categories, setCategories] = useState([]);

    const [overrides, setOverrides] = useState({});

    const [selected, setSelected] = useState(new Set());

    const [previewed, setPreviewed] = useState(false);

    const [dirty, setDirty] = useState(false);

    const [dialog, setDialog] = useState('');

    const [error, setError] = useState('');

    const [progress, setProgress] = useState('');


    const sourceYear = years.find(
        y => key(y.id) === sy
    );

    const targetYear = writable.find(
        y => key(y.id) === ty
    );

    const source =

        `${sourceYear?.name || ''} / ${

            sourceYear?.semesters.find(
                s => key(s.id) === ss
            )?.name || ''

        }`;

    const target =

        `${targetYear?.name || ''} / ${

            targetYear?.semesters.find(
                s => key(s.id) === ts
            )?.name || ''

        }`;


    const valid = Boolean(

        sourceYear?.semesters.some(
            s => key(s.id) === ss
        )

        && targetYear?.semesters.some(
            s => key(s.id) === ts
        )

        && ss !== ts

    );


    const params = {

        sourceyear: number(sy),

        sourcesemester: number(ss),

        targetyear: number(ty),

        targetsemester: number(ts)

    };


    function reset() {

        setRows([]);

        setCategories([]);

        setOverrides({});

        setSelected(new Set());

        setPreviewed(false);

        setDirty(false);

        setError('');

        setProgress('');
    }


    function changeYear(value, sourceSide) {

        reset();

        if (sourceSide) {

            setSy(value);

            setSs('');

        } else {

            setTy(value);

            setTs('');
        }
    }


    function changeSem(value, sourceSide) {

        reset();

        if (sourceSide) {

            setSs(value);

        } else {

            setTs(value);
        }
    }


    // Generate or revalidate copy preview.

    async function preview() {

        if (!valid || busy) return;

        setBusy(true);

        setError('');

        try {

            const mappings = Object.entries(overrides)

                .filter(([, v]) => v > 0)

                .map(([id, v]) => ({

                    sourceid: Number(id),

                    targetcategory: v

                }));


            const response = await api(

                'cataloguecopypreview',

                {
                    ...params,
                    mappings
                }
            );


            setRows(response.rows);

            setCategories(response.categories);


            setSelected(

                new Set(

                    response.rows.filter(r =>

                        r.status === 'ready'

                        && (
                            !previewed
                            || selected.has(r.sourceid)
                        )

                    ).map(r => r.sourceid)

                )
            );

            setPreviewed(true);

            setDirty(false);

        } catch (e) {

            setError(e.message);

            setDirty(true);

        } finally {

            setBusy(false);
        }
    }


    const chosen = rows.filter(r =>

        r.status === 'ready'

        && selected.has(r.sourceid)

    );


    function toggle(id, on) {

        setSelected(old => {

            const next = new Set(old);

            if (on) {

                next.add(id);

            } else {

                next.delete(id);
            }

            return next;

        });
    }


    // Copy selected entries in batches of 50.

    async function copy() {

        if (
            busy
            || dirty
            || !valid
            || !chosen.length
        ) {
            return;
        }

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

                    .map(r => ({

                        sourceid: r.sourceid,

                        targetcategory: r.targetcategory,

                        fingerprint: r.fingerprint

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

                    response.rows.map(r => [
                        r.sourceid,
                        r
                    ])

                );


                setRows(old => old.map(

                    r => results.get(r.sourceid) || r

                ));


                setSelected(old =>

                    new Set(

                        [...old].filter(
                            id => !results.has(id)
                        )

                    )

                );

                done += batch.length;
            }


            setDialog('complete');

        } catch (e) {

            setError(

                `${e.message} Earlier successful batches are retained. Download the report and preview again before retrying.`

            );

            setDirty(true);

            setDialog('');

        } finally {

            setBusy(false);

            setProgress('');
        }
    }


    const manual = {

        selected,

        overrides,

        categories,

        dirty,

        toggle,

        clear: () => setSelected(new Set()),

        selectMatching: list =>

            setSelected(old => new Set([

                ...old,

                ...list.filter(

                    r => r.status === 'ready'

                ).map(r => r.sourceid)

            ])),

        map: (id, v) => {

            setOverrides(old => ({
                ...old,
                [id]: v
            }));

            setDirty(true);
        }
    };


    return (

        <>

            <section className="lfm-assignment-panel">

                <div className="lfm-academic-heading">

                    <div className="lfm-academic-icon">

                        <Copy size={25} />

                    </div>

                    <div>

                        <h2>Manual Course Copy</h2>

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

                        onYear={v => changeYear(v, true)}

                        onSemester={v => changeSem(v, true)}

                    />

                    <Scope

                        title="Copy to"

                        years={writable}

                        year={ty}

                        semester={ts}

                        busy={busy}

                        onYear={v => changeYear(v, false)}

                        onSemester={v => changeSem(v, false)}

                    />

                </div>

                <p className="small text-muted mt-3">

                    Names, overviews and PNG images are copied.
                    Existing entries are skipped. No actual courses,
                    enrolments, instructors or grades are copied.
                    Only existing destination categories can be used.

                </p>

                {ss && ss === ts && (

                    <div className="alert alert-warning">

                        Choose a different destination semester.

                    </div>

                )}

                {error && (

                    <div className="alert alert-danger" role="alert">

                        {error}

                    </div>

                )}

                <button

                    type="button"

                    className="btn btn-primary lfm-inline-button"

                    disabled={!valid || busy}

                    onClick={preview}

                >

                    <RefreshCw size={16} />

                    {busy

                        ? 'Processing...'

                        : previewed

                            ? 'Recheck Mappings / Preview Again'

                            : 'Preview Copy'

                    }

                </button>

            </section>


            {previewed && (

                <>

                    <div className="lfm-rollover-metrics">

                        {[
                            'ready',
                            'copied',
                            'existing',
                            'blocked'
                        ].map(k => (

                            <div key={k}>

                                <strong>

                                    {rows.filter(
                                        r => r.status === k
                                    ).length}

                                </strong>

                                <span>{labels[k]}</span>

                            </div>

                        ))}

                    </div>

                    {dirty && (

                        <div className="alert alert-warning">

                            Mappings or source data changed.
                            Recheck the preview before selecting
                            or copying more courses.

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

                                cataloguePath(ty, ts, false)

                            )}

                        >

                            View Destination Catalogue

                        </button>

                    </div>

                </>

            )}


            {dialog && (

                <ActionDialog

                    title={dialog === 'confirm'

                        ? 'Confirm Course Copy'

                        : 'Course Copy Completed'

                    }

                    busy={busy}

                    busyLabel={progress || 'Copying...'}

                    onClose={() => setDialog('')}

                    onConfirm={dialog === 'confirm'

                        ? copy

                        : undefined

                    }

                    confirmLabel="Confirm Copy"

                >

                    {dialog === 'confirm' ? (

                        <p>

                            Copy {chosen.length} selected catalogue
                            entries to {target}?

                            Duplicate destination entries will remain
                            unchanged. No actual course or instructor
                            relationship will be created.

                        </p>

                    ) : (

                        <p>

                            Review the copy results and download
                            the report. The original courses and
                            current academic settings remain unchanged.

                        </p>

                    )}

                </ActionDialog>

            )}

        </>

    );
}


// ==================================================
// EXISTING AUTOMATIC ACADEMIC YEAR ROLLOVER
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

        y => number(y.id) === number(data.currentyearid)

    );

    const viewed = data.runs?.find(

        r => key(r.id) === runid

    ) || latest;


    async function request(action, params = {}) {

        if (busy) return;

        setBusy(true);

        setError('');

        try {

            setData(await api(action, params));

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

            <section className="lfm-assignment-panel">

                <div className="lfm-academic-heading">

                    <div className="lfm-academic-icon">

                        <CalendarDays size={25} />

                    </div>

                    <div>

                        <h2>Current Academic Year</h2>

                        <p>

                            {current?.name
                                || 'No valid current academic year configured'}

                        </p>

                    </div>

                </div>

                <div className="lfm-rollover-years">

                    {data.years

                        .slice()

                        .sort((a, b) => a.startyear - b.startyear)

                        .map(y => (

                            <div key={y.id}>

                                <strong>{y.name}</strong>

                                <span className={

                                    y.status === 'current'

                                        ? 'text-success'

                                        : 'text-muted'

                                }>

                                    {y.status === 'locked' && (
                                        <Lock size={14} />
                                    )}

                                    {labels[y.status] || y.status}

                                </span>

                            </div>

                        ))

                    }

                </div>

                <p className="small text-muted mt-3 mb-0">

                    Only the current year permits assignments
                    and unassignments. Previous catalogues are
                    read-only; upcoming catalogues can be prepared.

                </p>

                <p className="small text-muted mt-2 mb-0">

                    Select the current academic year in Site
                    administration → Plugins → Local plugins →
                    Faculty &amp; Course Assignment settings.

                    Saving a new year queues automatic rollover.
                    Use this tab to monitor and retry it.

                </p>

                {latest && latest.status !== 'complete' && (

                    <p className="small text-warning mt-2 mb-0">

                        Finish the current rollover before
                        activating another academic year.

                    </p>

                )}

            </section>


            <section className="lfm-assignment-panel">

                <div className="lfm-assignment-toolbar">

                    <div>

                        <h2>Academic Year Rollover History</h2>

                        <p>

                            Recorded outcomes prevent duplicate
                            copies on retry.

                        </p>

                    </div>

                    <button

                        type="button"

                        className="btn btn-outline-secondary lfm-inline-button"

                        disabled={busy}

                        onClick={() => request('rolloverstatus')}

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

                                onChange={e =>
                                    setRunid(e.target.value)
                                }

                            >

                                {data.runs.map(r => (

                                    <option key={r.id} value={r.id}>

                                        {r.targetname}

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
                            ].map(k => (

                                <div key={k}>

                                    <strong>

                                        {viewed.counts[k] || 0}

                                    </strong>

                                    <span>{labels[k]}</span>

                                </div>

                            ))}

                        </div>

                        <p className="small text-muted mt-3">

                            {labels[viewed.status]}

                            {' · Started '}

                            {date(viewed.timecreated)}

                            {' · Last updated '}

                            {date(viewed.timemodified)}

                        </p>

                        {data.canactivate
                            && viewed.id === latest.id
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


            {viewed && (

                <Report

                    key={`run-${viewed.id}`}

                    rows={viewed.rows}

                    source={viewed.sourcename}

                    target={viewed.targetname}

                    busy={busy}

                />

            )}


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

                                { runid: number(viewed.id) }

                            )

                            : dialog === 'process'

                                ? () => request('rolloverprocess')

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
                            Existing destinations will not be overwritten.

                        </p>

                    ) : dialog === 'process' ? (

                        <p>

                            Process up to 50 queued catalogue
                            entries now?

                        </p>

                    ) : dialog === 'done' ? (

                        <p>

                            The next batch has been processed.
                            Review the copy report for remaining items.

                        </p>

                    ) : null}

                </ActionDialog>

            )}

        </>

    );
}


// ==================================================
// COMBINED COURSE COPY & ROLLOVER PAGE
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


    useEffect(() => {

        let active = true;

        setLoading(true);

        setError('');

        api('rolloverstatus')

            .then(d => {

                if (active) setData(d);

            })

            .catch(e => {

                if (active) setError(e.message);

            })

            .finally(() => {

                if (active) setLoading(false);

            });

        return () => {

            active = false;

        };

    }, [api, reload]);


    return (

        <>

            <Breadcrumb

                title={TITLE}

                backPath={backPath}

            />

            <header className="lfm-page-header">

                <h1>{TITLE}</h1>

                <p>

                    Copy catalogue courses between academic
                    scopes and monitor automatic academic-year
                    rollover.

                </p>

            </header>


            <div className="lfm-catalogue-page">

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


                {loading && (

                    <div className="lfm-loading" role="status">

                        Loading academic information...

                    </div>

                )}


                {error && (

                    <div className="alert alert-danger" role="alert">

                        {error}

                        {' '}

                        <button

                            type="button"

                            className="btn btn-outline-secondary"

                            onClick={() => setReload(v => v + 1)}

                        >

                            Reload

                        </button>

                    </div>

                )}


                {!loading && data && (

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