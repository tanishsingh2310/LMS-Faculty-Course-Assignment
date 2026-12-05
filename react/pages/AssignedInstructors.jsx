import React, { useState, useEffect } from 'react';

import {
    BookOpen,
    UsersRound,
    UserRound,
    FileText,
    ChevronDown,
    ChevronUp,
    ExternalLink,
    UserMinus
} from 'lucide-react';

import Breadcrumb from '../components/Breadcrumb';
import ActionDialog from '../components/ActionDialog';

import { cataloguePath } from '../utils/catalogueRoutes';
import { roleLabel } from '../utils/roleLabels';

import {
    TableControls,
    SortableHeader,
    Pagination
} from '../components/TableControls';

import {
    matchesSearch,
    optionsFor,
    option,
    equalsFilter,
    sortedRows,
    pageRows
} from '../utils/listTools';

import './CourseOverview.css';


const DEFAULT_QUERY = {
    search: '',
    type: '',
    department: '',
    school: '',
    availability: 'all',
    assignmentstatus: 'active',
    sort: 'name',
    direction: 'asc',
    page: 0,
    pagesize: 20
};


function Detail({ label, value }) {

    return (

        <div className="lfm-profile-detail">

            <span>{label}</span>

            <strong>{value ?? '—'}</strong>

        </div>

    );

}


function GeneratedSummary({ assignment }) {

    return (

        <section className="lfm-summary-preview">

            <div className="lfm-summary-heading">

                <FileText size={20} />

                <div>

                    <h3>

                        {assignment.origin === 'imported'

                            ? 'Imported Overview Snapshot'

                            : 'Generated Course Summary'

                        }

                    </h3>

                    <p>

                        {assignment.origin === 'imported'

                            ? 'Extracted at import. The original LearningPlex summary was not modified.'

                            : 'Summary captured when this course was assigned.'

                        }

                    </p>

                </div>

            </div>


            <div className="lfm-summary-content">

                <p>

                    <strong>Course Instructor:</strong>

                    {' '}

                    {assignment.instructorname || assignment.name}

                </p>


                <p className="lfm-summary-overview">

                    <strong>Course Overview:</strong>

                    {' '}

                    {assignment.overview || 'Overview unavailable.'}

                </p>

            </div>

        </section>

    );

}


export default function AssignedInstructors({

    api,
    id,
    initialYearId = '',
    initialSemesterId = '',
    initialArchived = false

}) {

    const [course, setCourse] = useState(null);
    const [rows, setRows] = useState([]);

    const [query, setQuery] = useState({
        ...DEFAULT_QUERY
    });

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState('');

    const [pending, setPending] = useState(null);

    const [busy, setBusy] = useState(false);

    const [notice, setNotice] = useState('');

    const [mutationError, setMutationError] = useState('');

    const [refreshFailed, setRefreshFailed] = useState(false);

    const [expanded, setExpanded] = useState(new Set());


    const updateQuery = values => setQuery(previous => ({

        ...previous,
        ...values,
        page: 0

    }));


    const live = document.getElementById(
        'local-facultymanager-root'
    )?.dataset.moodle === 'true';


    useEffect(() => {

        let active = true;

        setLoading(true);
        setError('');

        setExpanded(new Set());

        setRefreshFailed(false);


        api('catalogueinstructors', { id })

            .then(data => {

                if (!active) return;

                setCourse(data.course);
                setRows(data.rows);

            })

            .catch(err => {

                if (active) {
                    setError(err.message);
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

    }, [api, id]);


    const backPath = cataloguePath(

        initialYearId || course?.yearid,

        initialSemesterId || course?.semesterid,

        initialArchived || course?.active === false

    );


    const dataRows = rows.map(row => ({

        ...row,

        stafflabel: roleLabel(row.type),

        statuslabel:
            row.assignmentstatus === 'unassigned'
                ? 'Unassigned'
                : 'Active'

    }));


    const activeCount = dataRows.filter(
        row => row.assignmentstatus !== 'unassigned'
    ).length;


    async function unassign() {

        if (!pending || busy) return;

        setBusy(true);
        setMutationError('');
        setNotice('');

        try {

            const result = await api('unassigncourse', {
                assignmentid: pending.assignmentid
            });


            setNotice(

                result.otheractiveenrolment

                    ? 'Assignment removed. Another active enrolment remains; independent access is unchanged.'

                    : 'Assignment removed. The original course and its content have been retained.'

            );


            try {

                const data = await api(
                    'catalogueinstructors',
                    { id }
                );

                setCourse(data.course);
                setRows(data.rows);

            } catch {

                setRefreshFailed(true);

                setNotice(previous =>
                    `${previous} The list could not be refreshed. Reopen this page before making further changes.`
                );

            }


            setPending(null);

        } catch (err) {

            setMutationError(err.message);

        } finally {

            setBusy(false);

        }

    }


    const filtered = sortedRows(

        dataRows.filter(row =>

            matchesSearch(
                query.search,
                row.name,
                row.designation,
                row.stafflabel,
                row.department,
                row.school,
                row.fullname,
                row.shortname,
                row.overview
            )

            && equalsFilter(
                row.stafflabel,
                query.type
            )

            && equalsFilter(
                row.department,
                query.department
            )

            && equalsFilter(
                row.school,
                query.school
            )

            && (
                query.assignmentstatus === 'all'
                || row.assignmentstatus === query.assignmentstatus
            )

            && (
                query.availability === 'all'
                || (
                    query.availability === 'missing'
                        ? row.courseexists === false
                        : row.courseexists !== false
                )
            )

        ),

        query.sort,
        query.direction

    );


    const paged = pageRows(

        filtered,
        query.page,
        query.pagesize

    );


    const filters = [

        {
            key: 'type',
            label: 'Role',

            options: optionsFor(
                dataRows,
                'stafflabel',
                'All Roles'
            )
        },

        {
            key: 'department',
            label: 'Department',

            options: optionsFor(
                dataRows,
                'department',
                'All Departments'
            )
        },

        {
            key: 'school',
            label: 'Branch / School',

            options: optionsFor(
                dataRows,
                'school',
                'All Branches / Schools'
            )
        },

        {
            key: 'assignmentstatus',
            label: 'Assignment Status',

            options: [
                option('active', 'Active'),
                option('unassigned', 'Unassigned'),
                option('all', 'All Assignments')
            ]
        },

        {
            key: 'availability',
            label: 'Course Availability',

            options: [
                option('all', 'All Courses'),
                option('existing', 'Available'),
                option('missing', 'Missing Course')
            ]
        }

    ].map(control => ({

        ...control,

        value: query[control.key],

        onChange: value =>
            updateQuery({
                [control.key]: value
            })

    }));


    const columns = [

        ['Instructor', 'name'],

        ['Role', 'stafflabel'],

        ['Department', 'department'],

        ['Branch / School', 'school'],

        ['Course', 'fullname'],

        ['Status', 'statuslabel']

    ];


    function toggleSummary(assignmentid) {

        setExpanded(previous => {

            const next = new Set(previous);

            if (next.has(assignmentid)) {

                next.delete(assignmentid);

            } else {

                next.add(assignmentid);

            }

            return next;

        });

    }


    return (

        <>

            <Breadcrumb

                title="Assigned Instructors"

                backPath={backPath}

            />


            <header className="lfm-page-header">

                <h1>Assigned Instructors</h1>

                <p>

                    View instructors and individual courses
                    generated from this virtual course.

                </p>

            </header>


            {loading && (

                <div className="lfm-loading" role="status">

                    <span

                        className="spinner-border spinner-border-sm"

                        aria-hidden="true"

                    />

                    Loading assigned instructors...

                </div>

            )}


            {error && (

                <div className="alert alert-danger" role="alert">

                    {error}

                </div>

            )}


            {!loading && !error && course && (

                <div className="lfm-catalogue-page">

                    <section className="lfm-profile-panel">

                        <div className="lfm-course-profile-heading">

                            <div className="
                                lfm-course-thumbnail
                                lfm-course-profile-thumbnail
                            ">

                                {course.imageurl ? (

                                    <img
                                        src={course.imageurl}
                                        alt=""
                                    />

                                ) : (

                                    <BookOpen size={35} />

                                )}

                            </div>


                            <div>

                                <h2 className="lfm-profile-name">

                                    {course.fullname}

                                </h2>

                                <p className="lfm-profile-designation">

                                    Virtual Course

                                    {!course.active && ' · Archived'}

                                </p>

                            </div>

                        </div>


                        <div className="lfm-profile-details">

                            <Detail

                                label="Academic Year"

                                value={course.yearname}

                            />

                            <Detail

                                label="Semester"

                                value={course.semestername}

                            />

                            <Detail

                                label="Category"

                                value={course.categorypath}

                            />

                            <Detail

                                label="Assigned Instructors"

                                value={activeCount}

                            />

                        </div>


                        <div className="lfm-course-overview-panel">

                            <div className="lfm-overview-heading">

                                <FileText size={20} />

                                <h3>Course Overview</h3>

                            </div>

                            <div className="lfm-overview-text">

                                {course.overview || 'Overview unavailable.'}

                            </div>

                        </div>

                    </section>


                    {(pending || notice) && (

                        <ActionDialog

                            title={
                                pending
                                    ? 'Confirm Unassignment'
                                    : 'Assignment Removed'
                            }

                            onClose={() => {

                                setPending(null);
                                setNotice('');
                                setMutationError('');

                            }}

                            onConfirm={
                                pending
                                    ? unassign
                                    : undefined
                            }

                            confirmLabel="Confirm Unassign"

                            busy={busy}

                            busyLabel="Unassigning..."

                            danger

                            error={mutationError}

                        >

                            {pending ? (

                                <p>

                                    Remove
                                    {' '}<strong>{pending.name}</strong>
                                    {' '}from
                                    {' '}<strong>{pending.fullname}</strong>?
                                    The tracked enrolment will be suspended
                                    and the role granted by this plugin
                                    removed. The course, content and student
                                    enrolments will remain. Other access
                                    rights are unchanged.

                                </p>

                            ) : (

                                <p>{notice}</p>

                            )}

                        </ActionDialog>

                    )}


                    {refreshFailed && (

                        <p className="text-danger small" role="status">

                            Assignment list is out of date.
                            Reopen this page to enable further changes.

                        </p>

                    )}


                    <section className="card lfm-staff-panel">

                        <div className="card-body lfm-table-toolbar">

                            <div>

                                <h2 className="lfm-section-title">

                                    <UsersRound size={21} />

                                    Instructor Assignments

                                </h2>

                                <p className="text-muted small mb-0">

                                    {filtered.length} of {rows.length}
                                    {' '}assignment(s)

                                </p>

                            </div>

                        </div>


                        <TableControls

                            search={query.search}

                            onSearch={search =>
                                updateQuery({ search })
                            }

                            placeholder="Search instructor, course or overview..."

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


                        <div className="table-responsive">

                            <table className="
                                table
                                table-hover
                                align-middle
                                mb-0
                                lfm-staff-table
                                lfm-instructor-table
                            ">

                                <thead>

                                    <tr>

                                        {columns.map(([label, field]) => (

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

                                        <th scope="col">
                                            Course Summary / History
                                        </th>

                                        <th scope="col">
                                            Actions
                                        </th>

                                    </tr>

                                </thead>


                                <tbody>

                                    {paged.rows.map(row => {

                                        const isExpanded = expanded.has(
                                            row.assignmentid
                                        );

                                        const summaryId =
                                            `lfm-summary-${row.assignmentid}`;


                                        return (

                                            <React.Fragment
                                                key={row.assignmentid}
                                            >

                                                <tr>

                                                    <td>

                                                        <div className="lfm-person">

                                                            <div className="
                                                                lfm-avatar
                                                                border
                                                                text-primary
                                                            ">

                                                                <UserRound size={18} />

                                                            </div>


                                                            <div>

                                                                <strong>
                                                                    {row.name}
                                                                </strong>

                                                                <div className="text-muted small">

                                                                    {row.designation}

                                                                </div>

                                                            </div>

                                                        </div>

                                                    </td>


                                                    <td>

                                                        {roleLabel(row.type)}

                                                    </td>


                                                    <td>

                                                        {row.department || '—'}

                                                    </td>


                                                    <td>

                                                        {row.school || '—'}

                                                    </td>


                                                    <td>

                                                        <div className="lfm-generated-course">

                                                            <strong>
                                                                {row.fullname}
                                                            </strong>

                                                            <span>
                                                                {row.shortname}
                                                            </span>


                                                            {row.courseexists === false && (

                                                                <small className="text-danger">

                                                                    Course no longer exists.
                                                                    Administrator review required.

                                                                </small>

                                                            )}


                                                            {row.courseurl && (

                                                                <a

                                                                    href={row.courseurl}

                                                                    target="_blank"

                                                                    rel="noopener noreferrer"

                                                                    className="
                                                                        btn
                                                                        btn-outline-secondary
                                                                        btn-sm
                                                                        lfm-inline-button
                                                                    "

                                                                >

                                                                    <ExternalLink size={14} />

                                                                    Open Course

                                                                </a>

                                                            )}

                                                        </div>

                                                    </td>


                                                    <td>

                                                        {row.statuslabel}

                                                        {row.origin === 'imported' && (

                                                            <small className="d-block text-muted">

                                                                Imported relationship

                                                            </small>

                                                        )}

                                                    </td>


                                                    <td>

                                                        <button

                                                            type="button"

                                                            className="
                                                                btn
                                                                btn-outline-secondary
                                                                btn-sm
                                                                lfm-inline-button
                                                                lfm-summary-toggle
                                                            "

                                                            aria-expanded={isExpanded}

                                                            aria-controls={
                                                                isExpanded
                                                                    ? summaryId
                                                                    : undefined
                                                            }

                                                            onClick={() =>
                                                                toggleSummary(row.assignmentid)
                                                            }

                                                        >

                                                            <FileText size={15} />

                                                            {isExpanded
                                                                ? 'Hide Details'
                                                                : 'View Summary / History'}

                                                            {isExpanded

                                                                ? <ChevronUp size={14} />

                                                                : <ChevronDown size={14} />

                                                            }

                                                        </button>

                                                    </td>


                                                    <td>

                                                        {row.assignmentstatus === 'unassigned' ? (

                                                            <small className="text-muted">

                                                                Reassign from Assign Courses

                                                            </small>

                                                        ) : (

                                                            <button

                                                                type="button"

                                                                className="
                                                                    btn
                                                                    btn-outline-danger
                                                                    btn-sm
                                                                    lfm-inline-button
                                                                "

                                                                disabled={
                                                                    busy
                                                                    || refreshFailed
                                                                    || course.assignmentwritable !== true
                                                                    || row.canunassign !== true
                                                                }

                                                                title={
                                                                    row.canunassign
                                                                        ? 'Suspend tracked enrolment'
                                                                        : 'Administrator review required'
                                                                }

                                                                onClick={() => {

                                                                    setPending(row);
                                                                    setMutationError('');
                                                                    setNotice('');

                                                                }}

                                                            >

                                                                <UserMinus size={15} />

                                                                Unassign

                                                            </button>

                                                        )}


                                                        {row.assignmentstatus !== 'unassigned'
                                                            && !row.canunassign
                                                            && (

                                                                <small className="d-block text-muted">

                                                                    {course.assignmentwritable !== true

                                                                        ? 'Academic year locked'

                                                                        : row.origin === 'imported'

                                                                            ? 'Existing enrolment — manage in LearningPlex'

                                                                            : 'Ownership review required'

                                                                    }

                                                                </small>

                                                            )}

                                                    </td>

                                                </tr>


                                                {isExpanded && (

                                                    <tr className="lfm-expanded-summary-row">

                                                        <td

                                                            colSpan={8}

                                                            id={summaryId}

                                                        >

                                                            <GeneratedSummary
                                                                assignment={row}
                                                            />


                                                            <div className="mt-3">

                                                                <h3 className="h6">
                                                                    Assignment History
                                                                </h3>


                                                                {row.history?.length ? (

                                                                    <ul className="mb-0">

                                                                        {row.history.map((entry, index) => (

                                                                            <li key={index}>

                                                                                {({
                                                                                    assigned: 'Assigned',
                                                                                    unassigned: 'Unassigned',
                                                                                    reassigned: 'Reassigned',
                                                                                    imported: 'Imported existing relationship'
                                                                                })[entry.action] || entry.action}

                                                                                {' — '}

                                                                                {entry.actor}

                                                                                {' — '}

                                                                                {new Date(
                                                                                    entry.timecreated * 1000
                                                                                ).toLocaleString()}

                                                                            </li>

                                                                        ))}

                                                                    </ul>

                                                                ) : (

                                                                    <p>No recorded history.</p>

                                                                )}

                                                            </div>

                                                        </td>

                                                    </tr>

                                                )}

                                            </React.Fragment>

                                        );

                                    })}


                                    {!filtered.length && (

                                        <tr>

                                            <td

                                                colSpan={8}

                                                className="lfm-empty"

                                            >

                                                <UsersRound size={28} />

                                                <p className="mt-2 mb-0">

                                                    {rows.length

                                                        ? 'No matching assignments found. Change the Assignment Status filter to see history.'

                                                        : 'No instructors have been assigned this course yet.'

                                                    }

                                                </p>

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

                            noun="assignments"

                            onPage={page =>
                                setQuery(previous => ({
                                    ...previous,
                                    page
                                }))
                            }

                        />

                    </section>


                    <div className="alert alert-info mb-0">

                        Unassignment retains the original LearningPlex course.
                        Reassignment restores the tracked enrolment when eligible.
                        Other access rights are unchanged.
                        Generated summaries are assignment snapshots.
                        Imported overviews are extracted snapshots;
                        existing course summaries and enrolments are not changed.

                        {!live && (

                            ' Course assignments shown in this preview are simulated.'

                        )}

                    </div>

                </div>

            )}

        </>

    );

}