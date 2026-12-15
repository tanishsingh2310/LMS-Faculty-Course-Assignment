import React, { useState, useEffect } from 'react';

import {
    Plus,
    Upload,
    BookOpen,
    Database,
    FolderOpen,
    Copy
} from 'lucide-react';

import Breadcrumb from '../components/Breadcrumb';
import ActionDialog from '../components/ActionDialog';
import AcademicFilters from '../components/AcademicFilters';

import CatalogueTree, {
    countCatalogueCourses
} from '../components/CatalogueTree';

import { navigate } from '../utils/navigation';
import { cataloguePath } from '../utils/catalogueRoutes';
import { TableControls } from '../components/TableControls';

import {
    categoryOptions,
    filterCourseTree,
    option,
    treeSortOptions
} from '../utils/listTools';

import {
    useCascadingFilters
} from '../utils/useCascadingFilters.js';


const DEFAULT_FILTERS = {
    search: '',
    category: '',
    status: 'active',
    assignments: 'all',
    sort: 'name-asc'
};

const sortOptions = [

    ...treeSortOptions,

    option('count-desc', 'Most Assigned Instructors'),

    option('count-asc', 'Fewest Assigned Instructors'),

    option('created-desc', 'Newest Courses'),

    option('created-asc', 'Oldest Courses')

];


export default function CourseCatalogue({

    api,

    initialYearId = '',

    initialSemesterId = '',

    initialArchived = false

}) {

    const [years, setYears] = useState([]);

    const [yearId, setYearId] = useState('');

    const [semesterId, setSemesterId] = useState('');


    const [filters, setFilters] = useState({

        ...DEFAULT_FILTERS,

        status: initialArchived ? 'all' : 'active'

    });


    const updateFilter = (key, value) =>

        setFilters(old => ({
            ...old,
            [key]: value
        }));


    const [nodes, setNodes] = useState([]);

    const [loadedScope, setLoadedScope] = useState('');

    const [academicLoading, setAcademicLoading] =
        useState(true);

    const [treeLoading, setTreeLoading] =
        useState(false);

    const [academicError, setAcademicError] =
        useState('');

    const [error, setError] = useState('');

    const [notice, setNotice] = useState('');

    const [pending, setPending] = useState(null);

    const [busy, setBusy] = useState(false);


    // ==============================================
    // LOAD CURRENT ACADEMIC YEAR AND SEMESTER
    // ==============================================

    useEffect(() => {

        let active = true;

        setAcademicLoading(true);

        setAcademicError('');

        api('academic')

            .then(data => {

                if (!active) return;

                setYears(data.years);

                const year =

                    data.years.find(

                        y => String(y.id)
                            === String(initialYearId)

                    )

                    || data.years.find(

                        y => Number(y.id)
                            === Number(data.currentyearid)

                    );


                const semester =

                    year?.semesters.find(

                        s => String(s.id)
                            === String(initialSemesterId)

                    )

                    || year?.semesters.find(

                        s => Number(s.id)
                            === Number(data.currentsemesterid)

                    );


                setYearId(

                    year ? String(year.id) : ''

                );

                setSemesterId(

                    semester ? String(semester.id) : ''

                );

            })

            .catch(e => {

                if (active) {

                    setAcademicError(e.message);
                }

            })

            .finally(() => {

                if (active) {

                    setAcademicLoading(false);
                }

            });

        return () => {

            active = false;

        };

    }, [api, initialYearId, initialSemesterId]);


    // ==============================================
    // LOAD COURSE CATALOGUE
    // ==============================================

    useEffect(() => {

        setLoadedScope('');

        if (!yearId || !semesterId) {

            setNodes([]);

            setTreeLoading(false);

            return;
        }

        let active = true;

        setTreeLoading(true);

        setNodes([]);

        setError('');

        api('catalogue', {

            yearid: Number(yearId),

            semesterid: Number(semesterId),

            includearchived: true

        })

            .then(data => {

                if (active) {

                    setNodes(data.nodes);

                    setLoadedScope(
                        `${yearId}:${semesterId}`
                    );
                }

            })

            .catch(e => {

                if (active) {

                    setError(e.message);
                }

            })

            .finally(() => {

                if (active) {

                    setTreeLoading(false);
                }

            });

        return () => {

            active = false;

        };

    }, [api, yearId, semesterId]);


    // ==============================================
    // BIDIRECTIONAL CASCADING FILTERS
    // ==============================================

    const facet = useCascadingFilters(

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

            predicate: c =>

                (

                    q.status === 'all'

                    || (

                        q.status === 'active'

                            ? c.active

                            : !c.active

                    )

                )

                &&

                (

                    q.assignments === 'all'

                    || (

                        q.assignments === 'with'

                            ? Number(c.assignmentcount || 0) > 0

                            : Number(c.assignmentcount || 0) === 0

                    )

                )

        }),

        !treeLoading

        && !academicLoading

        && !academicError

        && !error

        && !busy

        && loadedScope === `${yearId}:${semesterId}`,

        updateFilter

    );


    const filteredNodes = facet.result;

    const includeArchived =
        facet.query.status !== 'active';


    const controls = [

        ...facet.controls,

        {

            key: 'sort',

            label: 'Sort Within Categories',

            options: sortOptions,

            value: filters.sort,

            onChange: v => updateFilter('sort', v)

        }

    ];


    const writable = years.find(

        y => String(y.id) === yearId

    )?.cataloguewritable === true;


    const total =
        countCatalogueCourses(nodes);

    const filteredTotal =
        countCatalogueCourses(filteredNodes);


    function openPage(page) {

        navigate(

            cataloguePath(

                yearId,

                semesterId,

                includeArchived,

                page

            )

        );
    }


    function resetSelection() {

        setNodes([]);

        setLoadedScope('');

        setPending(null);

        setNotice('');

        setError('');

        setFilters(old => ({

            ...DEFAULT_FILTERS,

            status: old.status

        }));
    }


    // ==============================================
    // ARCHIVE / RESTORE / DELETE
    // ==============================================

    async function changeCourseStatus() {

        if (!pending || busy || !writable) {

            return;
        }

        const course = pending;

        const deleting =
            course.operation === 'delete';

        const newStatus = !course.active;


        setBusy(true);

        setError('');

        setNotice('');


        try {

            const response = await api(

                deleting

                    ? 'deletecatalogue'

                    : 'setcatalogueactive',

                deleting

                    ? { id: course.id }

                    : {

                        id: course.id,

                        active: newStatus

                    }

            );


            const updateTree = items => items.map(node => ({

                ...node,

                courses: (node.courses || []).flatMap(item =>

                    Number(item.id) !== Number(course.id)

                        ? [item]

                        : deleting

                            ? []

                            : [response.course]

                ),

                children: updateTree(node.children || [])

            }));


            setNodes(updateTree);


            setNotice(

                `${course.fullname} has been ${

                    deleting

                        ? 'deleted'

                        : newStatus

                            ? 'restored'

                            : 'archived'

                }.`

            );


            setPending(null);

        } catch (e) {

            setError(e.message);

        } finally {

            setBusy(false);
        }
    }


    return (

        <>

            <Breadcrumb title="Course Catalogue" />

            <header className="lfm-page-header">

                <h1>Course Catalogue</h1>

                <p>

                    Create and manage reusable course catalogue
                    entries for faculty and instructor assignments.

                </p>

            </header>


            <div className="lfm-catalogue-page">

                <div className="lfm-page-actions">

                    {/* Single combined copy and rollover button. */}

                    <button

                        type="button"

                        className="btn btn-outline-secondary lfm-inline-button lfm-copy-entry-button"

                        disabled={busy}

                        onClick={() =>
                            openPage('/courses/rollover')
                        }

                    >

                        <Copy size={18} />

                        Course Copy &amp; Academic Year Rollover

                    </button>


                    <button

                        type="button"

                        className="btn btn-outline-secondary lfm-inline-button"

                        disabled={busy}

                        onClick={() =>
                            openPage('/courses/import-existing')
                        }

                    >

                        <Database size={18} />

                        Import Existing LearningPlex Courses

                    </button>


                    <button

                        type="button"

                        className="btn btn-outline-secondary lfm-inline-button"

                        disabled={busy || !writable}

                        onClick={() =>
                            openPage('/courses/bulk-upload')
                        }

                    >

                        <Upload size={18} />

                        Bulk Upload

                    </button>


                    <button

                        type="button"

                        className="btn btn-primary lfm-inline-button"

                        disabled={busy || !writable}

                        onClick={() =>
                            openPage('/courses/create')
                        }

                    >

                        <Plus size={19} />

                        Create Course

                    </button>

                </div>


                {academicLoading && (

                    <div className="lfm-loading" role="status">

                        <span

                            className="spinner-border spinner-border-sm"

                            aria-hidden="true"

                        />

                        Loading academic categories...

                    </div>

                )}


                {academicError && (

                    <div className="alert alert-danger" role="alert">

                        {academicError}

                    </div>

                )}


                {!academicLoading && !academicError && (

                    <AcademicFilters

                        years={years}

                        yearId={yearId}

                        semesterId={semesterId}

                        disabled={busy}

                        onYearChange={v => {

                            resetSelection();

                            setYearId(v);

                            const semester = years.find(

                                y => String(y.id) === v

                            )?.semesters.find(

                                s => s.iscurrent

                            );

                            setSemesterId(

                                semester

                                    ? String(semester.id)

                                    : ''

                            );

                        }}

                        onSemesterChange={v => {

                            resetSelection();

                            setSemesterId(v);

                        }}

                    />

                )}


                <section className="lfm-assignment-panel">

                    <div className="lfm-assignment-toolbar">

                        <div>

                            <h2>Course Catalogue Entries</h2>

                            <p>

                                Manage catalogue courses without
                                creating actual LearningPlex courses.

                            </p>

                        </div>

                        {semesterId && !treeLoading && (

                            <span className="lfm-tree-count">

                                {filteredTotal} matching courses

                            </span>

                        )}

                    </div>


                    {semesterId && !treeLoading && (

                        <TableControls

                            search={filters.search}

                            onSearch={v =>
                                updateFilter('search', v)
                            }

                            placeholder="Search course, overview or category..."

                            filters={controls}

                            disabled={busy}

                            onReset={() => setFilters({

                                ...DEFAULT_FILTERS,

                                status: 'all'

                            })}

                        />

                    )}


                    {error && !pending && (

                        <div className="alert alert-danger" role="alert">

                            {error}

                        </div>

                    )}


                    {(pending || notice) && (

                        <ActionDialog

                            title={

                                pending

                                    ? (

                                        pending.operation === 'delete'

                                            ? 'Delete Course Catalogue Entry'

                                            : pending.active

                                                ? 'Archive Course Catalogue Entry'

                                                : 'Restore Course Catalogue Entry'

                                    )

                                    : 'Course Updated'

                            }

                            onClose={() => {

                                setPending(null);

                                setNotice('');

                                setError('');

                            }}

                            onConfirm={

                                pending

                                    ? changeCourseStatus

                                    : undefined

                            }

                            confirmLabel={

                                pending?.operation === 'delete'

                                    ? 'Confirm Delete'

                                    : pending?.active

                                        ? 'Confirm Archive'

                                        : 'Confirm Restore'

                            }

                            danger={
                                pending?.operation === 'delete'
                            }

                            busy={busy}

                            busyLabel="Saving..."

                            error={pending ? error : ''}

                        >

                            {!pending ? (

                                <p>{notice}</p>

                            ) : pending.operation === 'delete' ? (

                                <p>

                                    Permanently delete
                                    {' '}<strong>{pending.fullname}</strong>
                                    {' '}and its catalogue image?

                                    Any eligible leftover generated
                                    actual courses and their assignment
                                    history will also be deleted.

                                    Active assignments and protected
                                    courses prevent deletion.

                                    This cannot be undone through this plugin.

                                </p>

                            ) : pending.active ? (

                                <p>

                                    Archive
                                    {' '}<strong>{pending.fullname}</strong>?

                                    This course will no longer be
                                    available for new assignments.

                                    Existing LearningPlex courses
                                    will remain unchanged.

                                </p>

                            ) : (

                                <p>

                                    Restore
                                    {' '}<strong>{pending.fullname}</strong>
                                    {' '}and make it available
                                    for future assignments?

                                </p>

                            )}

                        </ActionDialog>

                    )}


                    {!semesterId
                        && !academicLoading
                        && !academicError
                        && (

                            <div className="lfm-tree-empty-state">

                                <FolderOpen
                                    size={42}
                                    className="text-primary"
                                />

                                <h3 className="h5">

                                    Select Academic Details

                                </h3>

                                <p className="text-muted mb-0">

                                    Select an academic year and
                                    semester to view the course catalogue.

                                </p>

                            </div>

                        )

                    }


                    {treeLoading && (

                        <div className="lfm-loading" role="status">

                            <span

                                className="spinner-border spinner-border-sm"

                                aria-hidden="true"

                            />

                            Loading course catalogue...

                        </div>

                    )}


                    {semesterId
                        && !treeLoading
                        && !academicError
                        && (

                            <>

                                <div className="lfm-catalogue-summary">

                                    <BookOpen size={17} />

                                    Showing {filteredTotal} of {total}

                                    {' '}course catalogue entries

                                </div>

                                <CatalogueTree

                                    nodes={filteredNodes}

                                    disabled={busy}

                                    onEdit={course =>
                                        openPage(`/courses/${course.id}/edit`)
                                    }

                                    onViewInstructors={course =>
                                        openPage(`/courses/${course.id}/instructors`)
                                    }

                                    onDelete={course => {

                                        setPending({

                                            ...course,

                                            operation: 'delete'

                                        });

                                        setNotice('');

                                        setError('');

                                    }}

                                    onChangeStatus={course => {

                                        setPending(course);

                                        setNotice('');

                                        setError('');

                                    }}

                                />

                            </>

                        )

                    }

                </section>

            </div>

        </>

    );
}