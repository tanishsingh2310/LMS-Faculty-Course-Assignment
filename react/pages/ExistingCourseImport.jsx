import React, {
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';

import {
    Database,
    Search,
    Download,
    ExternalLink,
    FileCheck2
} from 'lucide-react';

import Breadcrumb from '../components/Breadcrumb';
import AcademicFilters from '../components/AcademicFilters';
import ActionDialog from '../components/ActionDialog';

import {
    TableControls,
    SortableHeader,
    Pagination
} from '../components/TableControls';

import { cataloguePath } from '../utils/catalogueRoutes';
import { navigate } from '../utils/navigation';
import { roleLabel } from '../utils/roleLabels';

import {
    matchesSearch,
    optionsFor,
    option,
    pageRows,
    sortedRows,
    equalsFilter
} from '../utils/listTools';

import {
    validateOverview,
    MAX_OVERVIEW_LENGTH
} from '../utils/courseOverview';

import './ExistingCourseImport.css';

const DEFAULT_QUERY = {
    search: '',
    category: '',
    status: 'all',
    sort: 'fullname',
    direction: 'asc',
    page: 0,
    pagesize: 20
};

const labels = {
    ready: 'Ready',
    review: 'Review required',
    blocked: 'Blocked',
    existing: 'Already registered',
    imported: 'Imported',
    failed: 'Failed'
};

function editable(group, edit) {

    if (
        ['blocked', 'existing', 'imported', 'failed']
            .includes(group.status)
    ) {
        return false;
    }

    if (group.status === 'review' && !edit?.reviewed) {
        return false;
    }

    if (group.catalogueid) {
        return true;
    }

    try {

        validateOverview(
            edit?.overview ?? group.overview
        );

    } catch {

        return false;

    }

    return Boolean(
        edit?.image
        || Number(edit?.imageid ?? group.imageid)
    );

}

function csvCell(value) {

    let text = String(value ?? '');

    if (
        /^\s*[=+\-@＝＋－＠]/.test(text)
        || /^[\t\r\n]/.test(text)
    ) {
        text = "'" + text;
    }

    return `"${text.replace(/"/g, '""')}"`;

}

function downloadReport(groups, results) {

    const rows = [[

        'fullname',
        'category',
        'sourcecourses',
        'newlinks',
        'alreadylinked',
        'status',
        'createdcatalogue',
        'registeredlinks',
        'details'

    ]];

    for (const group of groups) {

        const result = results[group.id];

        rows.push([

            group.fullname,

            group.categorypath,

            group.sourcecount,

            group.newlinks,

            group.linked,

            labels[result?.status || group.status]
                || group.status,

            result?.created ?? '',

            result?.linked ?? '',

            [
                result?.message,
                ...group.issues,
                ...group.warnings
            ].filter(Boolean).join('; ')

        ]);

    }

    const url = URL.createObjectURL(

        new Blob(

            [
                '\uFEFF',
                rows.map(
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

    a.download =
        'learningplex-existing-course-import-report.csv';

    document.body.appendChild(a);

    a.click();

    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

}

function GroupDetails({
    group,
    edit,
    update,
    busy,
    onError
}) {

    const overview =
        edit?.overview ?? group.overview ?? '';

    const imageid =
        edit?.imageid ?? group.imageid ?? 0;

    const file = edit?.image ?? null;

    const disabled = busy
        || ['blocked', 'existing', 'imported', 'failed']
            .includes(group.status);

    return (

        <div className="lfm-migration-detail">

            {group.issues.length > 0 && (

                <div className="alert alert-danger">

                    <strong>Resolve before importing</strong>

                    <ul className="mb-0">

                        {group.issues.map((issue, i) => (

                            <li key={i}>{issue}</li>

                        ))}

                    </ul>

                </div>

            )}

            {group.warnings.length > 0 && (

                <div className="alert alert-warning">

                    <strong>Review notes</strong>

                    <ul className="mb-0">

                        {group.warnings.map((issue, i) => (

                            <li key={i}>{issue}</li>

                        ))}

                    </ul>

                </div>

            )}

            <h3 className="h6">

                Existing LearningPlex Courses
                and Instructor Relationships

            </h3>

            <div className="lfm-migration-sources">

                {group.sources.map(source => (

                    <section
                        key={source.id}
                        className="lfm-migration-source"
                    >

                        <strong>{source.fullname}</strong>

                        <div className="small text-muted">
                            {source.shortname}
                        </div>

                        {source.url && (

                            <a
                                href={source.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="small lfm-inline-button"
                            >

                                <ExternalLink size={14} />

                                Open Course

                            </a>

                        )}

                        {source.instructors.length ? (

                            <ul className="mb-2 mt-2">

                                {source.instructors.map(instructor => (

                                    <li key={instructor.userid}>

                                        {instructor.name}

                                        {' — '}

                                        {roleLabel(instructor.type)}

                                        {' · '}

                                        {instructor.status}

                                    </li>

                                ))}

                            </ul>

                        ) : (

                            <p className="small mt-2 mb-2 text-muted">

                                No eligible instructor identified.
                                This source will not receive
                                an instructor link.

                            </p>

                        )}

                        <details>

                            <summary>
                                View proposed overview
                            </summary>

                            <div className="lfm-overview-text mt-2">

                                {source.overview || 'No usable overview.'}

                            </div>

                        </details>

                        <p className="small text-muted mb-0 mt-2">

                            {source.images.length

                                ? `Source images: ${source.images.map(
                                    image => image.name
                                ).join(', ')}`

                                : 'No eligible PNG or JPEG image.'

                            }

                        </p>

                    </section>

                ))}

            </div>

            {group.catalogueid ? (

                <div className="alert alert-info mb-0">

                    The course catalogue entry already exists

                    {group.archived ? ' and is archived' : ''}.

                    Its name, overview, image and status
                    will not be overwritten. Only missing
                    eligible instructor links will be registered.

                </div>

            ) : (

                <>

                    <div className="lfm-form-field">

                        <label>Course Overview *</label>

                        <select
                            className="form-select"
                            aria-label="Choose a source overview"
                            disabled={disabled}
                            value=""
                            onChange={event => {

                                const source = group.sources.find(

                                    item => String(item.id)
                                        === event.target.value

                                );

                                if (source) {

                                    update({
                                        overview: source.overview,
                                        reviewed: false
                                    });

                                }

                            }}
                        >

                            <option value="">

                                Copy a proposed overview
                                from a source course...

                            </option>

                            {group.sources
                                .filter(source => source.overview)
                                .map(source => (

                                    <option
                                        key={source.id}
                                        value={source.id}
                                    >

                                        {source.shortname}

                                    </option>

                                ))
                            }

                        </select>

                        <textarea
                            aria-label="Course Overview"
                            className="form-control lfm-overview-input"
                            rows={5}
                            maxLength={MAX_OVERVIEW_LENGTH}
                            value={overview}
                            disabled={disabled}
                            onChange={event => update({

                                overview: event.target.value,

                                reviewed: false

                            })}
                        />

                        <small className="text-muted">

                            Review extracted text and remove
                            any instructor-specific details
                            before reuse.

                            {' '}{overview.length.toLocaleString()}

                            {' / '}

                            {MAX_OVERVIEW_LENGTH.toLocaleString()}

                        </small>

                    </div>

                    <div className="lfm-form-field">

                        <label>Course Image *</label>

                        <select
                            className="form-select"
                            aria-label="Source course image"
                            value={file ? 0 : imageid}
                            disabled={disabled}
                            onChange={event => update({

                                imageid: Number(event.target.value),

                                image: null,

                                reviewed: false

                            })}
                        >

                            <option value={0}>

                                Select a source image...

                            </option>

                            {group.images.map(image => (

                                <option
                                    key={image.id}
                                    value={image.id}
                                >

                                    {image.course}
                                    {' — '}
                                    {image.name}

                                    {image.mime === 'image/jpeg'
                                        ? ' (convert to PNG)'
                                        : ''
                                    }

                                </option>

                            ))}

                        </select>

                        <label className="small">

                            Or upload a replacement PNG
                            (maximum 5 MB)

                        </label>

                        <input
                            aria-label="Replacement course image"
                            type="file"
                            accept=".png,image/png"
                            className="form-control"
                            disabled={disabled}
                            onChange={event => {

                                const selected =
                                    event.target.files?.[0];

                                event.target.value = '';

                                if (!selected) return;

                                if (

                                    !selected.name
                                        .toLowerCase()
                                        .endsWith('.png')

                                    || !selected.size

                                    || selected.size > 5 * 1024 * 1024

                                ) {

                                    onError(
                                        'Select a valid PNG of up to 5 MB.'
                                    );

                                    return;

                                }

                                update({

                                    image: selected,

                                    imageid: 0,

                                    reviewed: false

                                });

                            }}
                        />

                        {file && (

                            <div className="small">

                                Selected: {file.name}

                                {' '}

                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-secondary"
                                    disabled={disabled}
                                    onClick={() => update({

                                        image: null,

                                        reviewed: false

                                    })}
                                >

                                    Remove

                                </button>

                            </div>

                        )}

                        <small className="text-muted">

                            Source files are checked and decoded
                            during import. JPEG conversion may
                            require a replacement PNG if the result
                            exceeds the limit.

                        </small>

                    </div>

                </>

            )}

            {group.status === 'review' && (

                <label className="form-check d-flex gap-2 align-items-start">

                    <input
                        type="checkbox"
                        className="form-check-input"
                        checked={Boolean(edit?.reviewed)}
                        disabled={disabled}
                        onChange={event => update({

                            reviewed: event.target.checked

                        })}
                    />

                    <span>

                        I reviewed the source details, overview,
                        image and instructor warnings, including
                        any course without an identified instructor.

                    </span>

                </label>

            )}

        </div>

    );

}

export default function ExistingCourseImport({

    api,
    initialYearId = '',
    initialSemesterId = '',
    initialArchived = false

}) {

    const [years, setYears] = useState([]);
    const [yearId, setYearId] = useState('');
    const [semesterId, setSemesterId] = useState('');

    const [categories, setCategories] = useState([]);
    const [scanCategory, setScanCategory] = useState('');

    const [groups, setGroups] = useState([]);
    const [scanned, setScanned] = useState(false);
    const [sourcecount, setSourcecount] = useState(0);

    const [edits, setEdits] = useState({});
    const [selected, setSelected] = useState(new Set());
    const [expanded, setExpanded] = useState(new Set());

    const [query, setQuery] = useState({
        ...DEFAULT_QUERY
    });

    const [results, setResults] = useState({});
    const [loading, setLoading] = useState(true);
    const [categoryLoading, setCategoryLoading] = useState(false);

    const [busy, setBusy] = useState(false);
    const [dialog, setDialog] = useState(null);
    const [progress, setProgress] = useState('');

    const running = useRef(false);

    const mounted = useRef(true);

    useEffect(() => {

        mounted.current = true;

        return () => {
            mounted.current = false;
        };

    }, []);

    useEffect(() => {

        let active = true;

        api('academic')
            .then(data => {

                if (!active) return;

                setYears(data.years);

                const year =

                    data.years.find(

                        item => String(item.id) ===
                            String(initialYearId)

                    )

                    || data.years.find(

                        item => Number(item.id) ===
                            Number(data.currentyearid)

                    );

                const semester =

                    year?.semesters.find(

                        item => String(item.id) ===
                            String(initialSemesterId)

                    )

                    || year?.semesters.find(

                        item => Number(item.id) ===
                            Number(data.currentsemesterid)

                    );

                setYearId(
                    year ? String(year.id) : ''
                );

                setSemesterId(
                    semester ? String(semester.id) : ''
                );

            })
            .catch(error => {

                if (active) {

                    setDialog({
                        type: 'error',
                        text: error.message
                    });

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

    }, [api, initialYearId, initialSemesterId]);

    useEffect(() => {

        let active = true;

        setCategories([]);
        setScanCategory('');

        setCategoryLoading(
            Boolean(yearId && semesterId)
        );

        if (yearId && semesterId) {

            api('categories', {

                yearid: Number(yearId),

                semesterid: Number(semesterId)

            })
                .then(data => {

                    if (active) {
                        setCategories(data.categories);
                    }

                })
                .catch(error => {

                    if (active) {

                        setDialog({
                            type: 'error',
                            text: error.message
                        });

                    }

                })
                .finally(() => {

                    if (active) {
                        setCategoryLoading(false);
                    }

                });

        }

        return () => {
            active = false;
        };

    }, [api, yearId, semesterId]);

    const backPath = cataloguePath(

        yearId || initialYearId,

        semesterId || initialSemesterId,

        initialArchived

    );

    const clear = () => {

        setGroups([]);
        setScanned(false);
        setSourcecount(0);

        setSelected(new Set());
        setEdits({});
        setExpanded(new Set());
        setResults({});

        setQuery({ ...DEFAULT_QUERY });

    };

    function updateEdit(id, values) {

        setEdits(previous => ({

            ...previous,

            [id]: {
                ...previous[id],
                ...values
            }

        }));

        setSelected(previous => {

            const next = new Set(previous);

            next.delete(id);

            return next;

        });

    }

    const displayed = useMemo(() =>

        groups.map(group => ({

            ...group,

            status: results[group.id]?.status || group.status

        })),

        [groups, results]

    );

    const filtered = useMemo(() =>

        sortedRows(

            displayed.filter(group =>

                equalsFilter(
                    group.categorypath,
                    query.category
                )

                && (
                    query.status === 'all'
                    || group.status === query.status
                )

                && matchesSearch(

                    query.search,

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

            query.sort,

            query.direction

        ),

        [displayed, query]

    );

    const paged = pageRows(
        filtered,
        query.page,
        query.pagesize
    );

    const eligible = displayed.filter(
        group => editable(group, edits[group.id])
    );

    const chosen = eligible.filter(
        group => selected.has(group.id)
    );

    const hidden = chosen.filter(

        group => !filtered.some(
            item => item.id === group.id
        )

    ).length;

    const updateQuery = values => setQuery(previous => ({

        ...previous,

        ...values,

        page: 0

    }));

    const filters = [

        {
            key: 'category',
            label: 'Category',
            value: query.category,

            options: optionsFor(
                displayed,
                'categorypath',
                'All Categories'
            ),

            onChange: category =>
                updateQuery({ category })
        },

        {
            key: 'status',
            label: 'Import Status',
            value: query.status,

            options: [

                option('all', 'All Groups'),

                ...Object.entries(labels).map(
                    ([value, label]) => option(value, label)
                )

            ],

            onChange: status =>
                updateQuery({ status })
        }

    ];

    async function scan() {

        if (
            running.current
            || !yearId
            || !semesterId
        ) {
            return;
        }

        running.current = true;

        setBusy(true);

        setDialog({
            type: 'scanning'
        });

        clear();

        try {

            const data = await api('existingcourses', {

                yearid: Number(yearId),

                semesterid: Number(semesterId),

                categoryid: Number(scanCategory) || 0

            });

            if (!mounted.current) return;

            setGroups(data.groups);

            setSourcecount(data.sourcecount);

            setScanned(true);

            setSelected(

                new Set(

                    data.groups
                        .filter(group =>

                            group.status === 'ready'

                            && editable(group)

                        )
                        .map(group => group.id)

                )

            );

            setDialog(null);

        } catch (error) {

            if (mounted.current) {

                setDialog({

                    type: 'error',

                    text: error.message

                });

            }

        } finally {

            running.current = false;

            if (mounted.current) {
                setBusy(false);
            }

        }

    }

    async function performImport() {

        if (running.current || !chosen.length) {
            return;
        }

        running.current = true;

        setBusy(true);

        const report = {};

        let done = 0;

        try {

            for (const group of chosen) {

                if (!mounted.current) break;

                setProgress(
                    `Processing ${done + 1} of ${chosen.length}: ${group.fullname}`
                );

                const edit = edits[group.id] || {};

                try {

                    const data = await api('existingimport', {

                        yearid: Number(yearId),

                        semesterid: Number(semesterId),

                        categoryid: group.categoryid,

                        namekey: group.id.split(':')[1],

                        fingerprint: group.fingerprint,

                        overview: group.catalogueid

                            ? ''

                            : (edit.overview ?? group.overview),

                        imageid:
                            Number(edit.imageid ?? group.imageid) || 0,

                        image: edit.image || null,

                        reviewed: true

                    });

                    report[group.id] = {

                        ...data,

                        message: data.status === 'existing'

                            ? 'Already registered. No changes.'

                            : 'Registration completed.'

                    };

                } catch (error) {

                    report[group.id] = {

                        status: 'failed',

                        created: 0,

                        linked: 0,

                        message: error.message

                    };

                }

                done++;

            }

            if (mounted.current) {

                setResults(previous => ({

                    ...previous,

                    ...report

                }));

                setSelected(new Set());

                setDialog({

                    type: 'complete',

                    report

                });

            }

        } finally {

            running.current = false;

            if (mounted.current) {

                setBusy(false);

                setProgress('');

            }

        }

    }

    function toggleGroup(id) {

        setExpanded(previous => {

            const next = new Set(previous);

            next.has(id)
                ? next.delete(id)
                : next.add(id);

            return next;

        });

    }

    function toggleSelected(id, checked) {

        setSelected(previous => {

            const next = new Set(previous);

            checked
                ? next.add(id)
                : next.delete(id);

            return next;

        });

    }

    return (

        <>

            <Breadcrumb

                title="Import Existing LearningPlex Courses"

                backPath={backPath}

            />

            <header className="lfm-page-header">

                <h1>Import Existing LearningPlex Courses</h1>

                <p className="small text-muted">

                    Registration in locked years is restricted
                    to site administrators and does not change
                    existing courses or enrolments.

                </p>

                <p>

                    Populate the course catalogue and register
                    existing instructor relationships without
                    creating or changing LearningPlex courses.

                </p>

            </header>

            <div className="lfm-catalogue-page">

                {loading ? (

                    <div className="lfm-loading">

                        Loading academic categories...

                    </div>

                ) : (

                    <AcademicFilters

                        years={years}

                        yearId={yearId}

                        semesterId={semesterId}

                        disabled={busy}

                        onYearChange={value => {

                            clear();

                            setYearId(value);

                            const year = years.find(
                                item => String(item.id) === String(value)
                            );

                            const semester = year?.semesters.find(
                                item => item.iscurrent
                            );

                            setSemesterId(
                                semester ? String(semester.id) : ''
                            );

                        }}

                        onSemesterChange={value => {

                            clear();

                            setSemesterId(value);

                        }}

                    />

                )}

                <section className="lfm-assignment-panel">

                    <div className="lfm-academic-heading">

                        <div className="lfm-academic-icon">

                            <Database size={25} />

                        </div>

                        <div>

                            <h2>Scan Existing Courses</h2>

                            <p>

                                Match category and full name,
                                then review the proposed course
                                catalogue entries and existing
                                instructor links.

                            </p>

                        </div>

                    </div>

                    <div className="lfm-form-field">

                        <label htmlFor="lfm-migration-category">

                            Scan Category

                        </label>

                        <select

                            id="lfm-migration-category"

                            className="form-select"

                            value={scanCategory}

                            disabled={

                                busy

                                || categoryLoading

                                || !semesterId

                            }

                            onChange={event => {

                                clear();

                                setScanCategory(event.target.value);

                            }}

                        >

                            <option value="">

                                Entire selected semester

                            </option>

                            {categories.map(category => (

                                <option
                                    key={category.id}
                                    value={category.id}
                                >

                                    {category.path}

                                </option>

                            ))}

                        </select>

                        <small className="text-muted">

                            Includes subcategories. For large semesters,
                            scan smaller categories
                            (maximum 1,000 source courses per scan).

                        </small>

                    </div>

                    <div className="alert alert-info mt-3">

                        The Visiting Faculty, Laboratory Instructors /
                        Assistants / Technicians and Teaching Staff
                        roles must be enabled in both System and
                        Course contexts.

                        Only direct course roles with active enrolments
                        and matching system roles are registered.

                        Courses without an identified instructor
                        can be imported as catalogue-only records
                        after review.

                        Conflicting instructor relationships must
                        be resolved before import.

                        Existing course content, images, student
                        data and enrolments remain unchanged.

                    </div>

                    <button

                        type="button"

                        className="btn btn-primary lfm-inline-button"

                        disabled={

                            busy

                            || loading

                            || categoryLoading

                            || !yearId

                            || !semesterId

                        }

                        onClick={scan}

                    >

                        <Search size={18} />

                        {scanned ? 'Scan Again' : 'Scan & Preview'}

                    </button>

                </section>

                {scanned && (

                    <section className="card lfm-staff-panel">

                        <div className="card-body lfm-table-toolbar">

                            <div>

                                <h2 className="lfm-section-title">

                                    Migration Preview

                                </h2>

                                <p className="small text-muted mb-0">

                                    {sourcecount} existing courses

                                    {' · '}

                                    {groups.length} course catalogue groups

                                    {' · '}

                                    {eligible.length} eligible

                                    {' · '}

                                    {groups.filter(
                                        group => group.status === 'blocked'
                                    ).length} blocked

                                </p>

                            </div>

                            <button

                                type="button"

                                className="btn btn-outline-secondary lfm-inline-button"

                                disabled={busy}

                                onClick={() =>
                                    downloadReport(groups, results)
                                }

                            >

                                <Download size={16} />

                                Download Report

                            </button>

                        </div>

                        <TableControls

                            search={query.search}

                            onSearch={search =>
                                updateQuery({ search })
                            }

                            placeholder="Search course, instructor or category..."

                            filters={filters}

                            pageSize={query.pagesize}

                            onPageSize={pagesize =>
                                updateQuery({ pagesize })
                            }

                            onReset={() =>
                                setQuery({ ...DEFAULT_QUERY })
                            }

                            disabled={busy}

                        />

                        <div className="lfm-migration-selection">

                            <button

                                type="button"

                                className="btn btn-sm btn-outline-secondary"

                                disabled={busy}

                                onClick={() => setSelected(old =>

                                    new Set([

                                        ...old,

                                        ...filtered

                                            .filter(group =>
                                                editable(group, edits[group.id])
                                            )

                                            .map(group => group.id)

                                    ])

                                )}

                            >

                                Select All Matching

                            </button>

                            <button

                                type="button"

                                className="btn btn-sm btn-outline-secondary"

                                disabled={busy}

                                onClick={() => setSelected(new Set())}

                            >

                                Clear Selection

                            </button>

                            <span className="small text-muted">

                                {chosen.length} selected

                                {hidden
                                    ? ` (${hidden} hidden by filters)`
                                    : ''
                                }

                            </span>

                        </div>

                        <div className="table-responsive">

                            <table className="table table-hover align-middle mb-0 lfm-staff-table lfm-migration-table">

                                <thead>

                                    <tr>

                                        <th scope="col">Select</th>

                                        {[

                                            ['Course', 'fullname'],

                                            ['Category', 'categorypath'],

                                            ['Source Courses', 'sourcecount'],

                                            ['New Instructor Links', 'newlinks'],

                                            ['Status', 'status']

                                        ].map(([label, field]) => (

                                            <SortableHeader

                                                key={field}

                                                label={label}

                                                field={field}

                                                sortKey={query.sort}

                                                direction={query.direction}

                                                onSort={(sort, direction) =>
                                                    updateQuery({
                                                        sort,
                                                        direction
                                                    })
                                                }

                                            />

                                        ))}

                                        <th scope="col">Review</th>

                                    </tr>

                                </thead>

                                <tbody>

                                    {paged.rows.map(group => (

                                        <React.Fragment key={group.id}>

                                            <tr>

                                                <td>

                                                    <input

                                                        type="checkbox"

                                                        className="form-check-input"

                                                        aria-label={`Select ${group.fullname}`}

                                                        checked={

                                                            selected.has(group.id)

                                                            && editable(
                                                                group,
                                                                edits[group.id]
                                                            )

                                                        }

                                                        disabled={

                                                            busy

                                                            || !editable(
                                                                group,
                                                                edits[group.id]
                                                            )

                                                        }

                                                        onChange={event =>
                                                            toggleSelected(
                                                                group.id,
                                                                event.target.checked
                                                            )
                                                        }

                                                    />

                                                </td>

                                                <td>

                                                    <strong>
                                                        {group.fullname}
                                                    </strong>

                                                    {group.catalogueid > 0 && (

                                                        <small className="d-block text-muted">

                                                            Catalogue exists

                                                            {group.archived
                                                                ? ' · Archived'
                                                                : ''
                                                            }

                                                        </small>

                                                    )}

                                                </td>

                                                <td>
                                                    {group.categorypath}
                                                </td>

                                                <td>
                                                    {group.sourcecount}
                                                </td>

                                                <td>

                                                    {group.newlinks}

                                                    <small className="d-block text-muted">

                                                        {group.linked} already linked

                                                    </small>

                                                </td>

                                                <td>

                                                    <span className={

                                                        group.status === 'blocked'

                                                        || group.status === 'failed'

                                                            ? 'text-danger'

                                                            : group.status === 'review'

                                                                ? 'text-warning'

                                                                : group.status === 'ready'

                                                                    || group.status === 'imported'

                                                                    ? 'text-success'

                                                                    : 'text-muted'

                                                    }>

                                                        {labels[group.status]}

                                                    </span>

                                                    {results[group.id]?.message && (

                                                        <small className="d-block">

                                                            {results[group.id].message}

                                                        </small>

                                                    )}

                                                </td>

                                                <td>

                                                    <button

                                                        type="button"

                                                        className="btn btn-outline-secondary btn-sm"

                                                        disabled={busy}

                                                        aria-expanded={
                                                            expanded.has(group.id)
                                                        }

                                                        onClick={() =>
                                                            toggleGroup(group.id)
                                                        }

                                                    >

                                                        {expanded.has(group.id)

                                                            ? 'Hide Details'

                                                            : 'Review Details'

                                                        }

                                                    </button>

                                                </td>

                                            </tr>

                                            {expanded.has(group.id) && (

                                                <tr>

                                                    <td colSpan={7}>

                                                        <GroupDetails

                                                            group={group}

                                                            edit={edits[group.id]}

                                                            update={values =>
                                                                updateEdit(
                                                                    group.id,
                                                                    values
                                                                )
                                                            }

                                                            busy={busy}

                                                            onError={text =>
                                                                setDialog({
                                                                    type: 'error',
                                                                    text
                                                                })
                                                            }

                                                        />

                                                    </td>

                                                </tr>

                                            )}

                                        </React.Fragment>

                                    ))}

                                    {!paged.rows.length && (

                                        <tr>

                                            <td
                                                colSpan={7}
                                                className="lfm-empty"
                                            >

                                                No matching course groups.

                                            </td>

                                        </tr>

                                    )}

                                </tbody>

                            </table>

                        </div>

                        <Pagination

                            page={paged.page}

                            pageSize={query.pagesize}

                            total={filtered.length}

                            noun="groups"

                            disabled={busy}

                            onPage={page =>
                                setQuery(previous => ({
                                    ...previous,
                                    page
                                }))
                            }

                        />

                        <div className="lfm-migration-selection">

                            <button

                                className="btn btn-outline-secondary"

                                type="button"

                                disabled={busy}

                                onClick={() => navigate(backPath)}

                            >

                                View Catalogue

                            </button>

                            <button

                                className="btn btn-primary lfm-inline-button"

                                type="button"

                                disabled={busy || !chosen.length}

                                onClick={() =>
                                    setDialog({ type: 'confirm' })
                                }

                            >

                                <FileCheck2 size={17} />

                                Import Selected ({chosen.length})

                            </button>

                        </div>

                    </section>

                )}

            </div>

            {dialog && (

                <ActionDialog

                    title={

                        dialog.type === 'scanning'

                            ? 'Scanning LearningPlex Courses'

                            : dialog.type === 'confirm'

                                ? 'Confirm Existing Course Import'

                                : dialog.type === 'complete'

                                    ? 'Import Results'

                                    : 'Unable to Complete Operation'

                    }

                    busy={busy}

                    busyLabel={progress || 'Processing...'}

                    onClose={() => setDialog(null)}

                    onConfirm={

                        dialog.type === 'confirm'

                            ? performImport

                            : undefined

                    }

                    confirmLabel="Confirm Import"

                    error={

                        dialog.type === 'error'

                            ? dialog.text

                            : ''

                    }

                >

                    {dialog.type === 'scanning' && (

                        <p>

                            Reading course metadata and existing
                            instructor relationships.

                        </p>

                    )}

                    {dialog.type === 'confirm' && (

                        <>

                            <p>

                                Register {chosen.length} reviewed
                                course catalogue group(s) and up to

                                {' '}{chosen.reduce(

                                    (total, group) =>
                                        total + group.newlinks,

                                    0

                                )}

                                {' '}existing instructor relationship(s)?

                                No actual course or enrolment will
                                be created, suspended or modified.

                            </p>

                            <ul>

                                {chosen.map(group => (

                                    <li key={group.id}>

                                        {group.fullname}

                                        {' — '}

                                        {group.categorypath}

                                    </li>

                                ))}

                            </ul>

                            <p>

                                Each group is checked again immediately
                                before import. Groups that fail validation
                                will be reported separately.

                            </p>

                        </>

                    )}

                    {dialog.type === 'complete' && (

                        <>

                            <p>

                                <strong>

                                    {Object.values(dialog.report).reduce(

                                        (total, result) =>
                                            total + (result.created || 0),

                                        0

                                    )}

                                </strong>

                                {' '}course catalogue entries created;

                                {' '}<strong>

                                    {Object.values(dialog.report).reduce(

                                        (total, result) =>
                                            total + (result.linked || 0),

                                        0

                                    )}

                                </strong>

                                {' '}existing instructor links registered.

                            </p>

                            <p>

                                {Object.values(dialog.report).filter(

                                    result => result.status === 'failed'

                                ).length}

                                {' '}group(s) failed.

                                Review the results and download
                                the full report. Scan again before
                                retrying failed groups.

                            </p>

                        </>

                    )}

                </ActionDialog>

            )}

        </>

    );

}