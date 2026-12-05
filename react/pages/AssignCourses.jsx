import React, { useState, useEffect } from 'react';

import {
    BookOpen,
    AlertCircle,
    FolderOpen
} from 'lucide-react';

import Breadcrumb from '../components/Breadcrumb';
import ActionDialog from '../components/ActionDialog';
import StaffProfile from '../components/StaffProfile';
import AcademicFilters from '../components/AcademicFilters';

import CategoryTree, {
    collectCourses
} from '../components/CategoryTree';

import { TableControls } from '../components/TableControls';

import {
    categoryOptions,
    filterCourseTree,
    option,
    treeSortOptions
} from '../utils/listTools';

import { roleSingular } from '../utils/roleLabels';


const DEFAULT_FILTERS = {
    search: '',
    category: '',
    status: 'all',
    sort: 'name-asc'
};


// Loading indicator.

function Loading({ message = 'Loading...' }) {

    return (
        <div className="lfm-loading" role="status">

            <div
                className="spinner-border spinner-border-sm"
                aria-hidden="true"
            />

            <span>{message}</span>

        </div>
    );

}


// Courses available in the selected semester.

function SemesterCourses({
    api,
    type,
    staff,
    yearId,
    semesterId,
    onAssigned,
    onBusyChange,
    writable
}) {

    const [nodes, setNodes] = useState([]);

    const [filters, setFilters] = useState({
        ...DEFAULT_FILTERS
    });

    const [selected, setSelected] = useState(new Set());
    const [assigned, setAssigned] = useState(new Set());

    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);

    const [error, setError] = useState('');
    const [result, setResult] = useState(null);


    const updateFilter = (key, value) => {

        setConfirming(false);

        setFilters(previous => ({
            ...previous,
            [key]: value
        }));

    };


    useEffect(() => {

        let active = true;

        setLoading(true);
        setError('');

        api('coursetree', {
            userid: staff.id,
            type,
            yearid: Number(yearId),
            semesterid: Number(semesterId)
        })

            .then(data => {

                if (!active) return;

                setNodes(data.nodes);

                setAssigned(
                    new Set(data.assignedids.map(Number))
                );

                setSelected(new Set());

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

    }, [api, type, staff.id, yearId, semesterId]);


    const allCourses = nodes.flatMap(collectCourses);


    const filteredNodes = filterCourseTree(nodes, {

        ...filters,

        predicate: course =>
            filters.status === 'all'
            || (
                filters.status === 'assigned'
                    ? assigned.has(Number(course.id))
                    : !assigned.has(Number(course.id))
            )

    });


    const visibleCourses =
        filteredNodes.flatMap(collectCourses);


    const availableCourses =
        visibleCourses.filter(
            course => !assigned.has(Number(course.id))
        );


    const visibleIds = new Set(
        visibleCourses.map(course => Number(course.id))
    );


    const hiddenSelected = [...selected].filter(
        id => !visibleIds.has(id)
    ).length;


    const controls = [

        {
            key: 'category',
            label: 'Category',
            options: categoryOptions(nodes)
        },

        {
            key: 'status',
            label: 'Assignment Status',
            options: [
                option('all', 'All Courses'),
                option('available', 'Available / Unassigned'),
                option('assigned', 'Already Assigned')
            ]
        },

        {
            key: 'sort',
            label: 'Sort Within Categories',
            options: treeSortOptions
        }

    ].map(control => ({

        ...control,

        value: filters[control.key],

        onChange: value =>
            updateFilter(control.key, value)

    }));


    const selectedCourses = allCourses.filter(
        course => selected.has(Number(course.id))
    );


    function toggleCourse(id) {

        if (!writable || busy || assigned.has(id)) {
            return;
        }

        setConfirming(false);
        setResult(null);

        setSelected(previous => {

            const next = new Set(previous);

            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }

            return next;

        });

    }


    function toggleGroup(ids, shouldSelect) {

        if (!writable || busy) return;

        setConfirming(false);
        setResult(null);

        setSelected(previous => {

            const next = new Set(previous);

            for (const id of ids) {

                if (assigned.has(id)) continue;

                if (shouldSelect) {
                    next.add(id);
                } else {
                    next.delete(id);
                }

            }

            return next;

        });

    }


    async function assignCourses() {

        if (!writable || busy || !selected.size) {
            return;
        }

        setBusy(true);
        onBusyChange(true);

        setError('');
        setResult(null);

        try {

            const response = await api('assigncourses', {

                userid: staff.id,
                type,

                yearid: Number(yearId),
                semesterid: Number(semesterId),

                catalogueids: [...selected]

            });

            setAssigned(
                new Set(response.assignedids.map(Number))
            );

            setSelected(new Set());
            setConfirming(false);
            setResult(response);

            onAssigned(response.coursecount);

        } catch (err) {

            setError(err.message);

        } finally {

            setBusy(false);
            onBusyChange(false);

        }

    }


    return (

        <section className="lfm-assignment-panel">

            <div className="lfm-assignment-toolbar">

                <div>

                    <h2>Available Courses</h2>

                    <p>
                        Select the courses you want to assign
                        to {staff.name}.
                    </p>

                </div>


                {!loading && (

                    <span className="lfm-tree-count">
                        {allCourses.length} courses
                    </span>

                )}

            </div>


            {error && !confirming && (

                <div
                    className="alert alert-danger"
                    role="alert"
                >

                    <div className="lfm-feedback-row">

                        <AlertCircle size={21} />

                        <span>{error}</span>

                    </div>

                </div>

            )}


            {loading && (
                <Loading message="Loading course categories..." />
            )}


            {!loading && allCourses.length > 0 && (

                <TableControls

                    search={filters.search}

                    onSearch={value =>
                        updateFilter('search', value)
                    }

                    placeholder="Search course, overview or category..."

                    filters={controls}

                    disabled={busy}

                    onReset={() => {

                        setConfirming(false);

                        setFilters({
                            ...DEFAULT_FILTERS
                        });

                    }}

                />

            )}


            {!loading && allCourses.length > 0 && (

                <p className="text-muted small mb-3">

                    Select All Matching and category Select all
                    apply only to courses matching the current
                    filters. Already assigned courses cannot
                    be selected again.

                </p>

            )}


            {!writable && (

                <div className="alert alert-info">

                    Assignments are locked for this academic year.
                    You can view and search existing courses.

                </div>

            )}


            {!loading && allCourses.length > 0 && (

                <div className="lfm-selection-toolbar">

                    <span className="text-muted small">

                        {visibleCourses.length} of {allCourses.length}
                        {' '}courses match · {availableCourses.length}
                        {' '}available

                    </span>


                    <div className="lfm-selection-actions">

                        <button

                            type="button"

                            className="btn btn-outline-secondary btn-sm"

                            disabled={
                                !writable
                                || busy
                                || availableCourses.length === 0
                            }

                            onClick={() => toggleGroup(

                                availableCourses.map(
                                    course => Number(course.id)
                                ),

                                true

                            )}

                        >

                            Select All Matching

                        </button>


                        <button

                            type="button"

                            className="btn btn-outline-secondary btn-sm"

                            disabled={
                                busy || selected.size === 0
                            }

                            onClick={() => {

                                setSelected(new Set());
                                setConfirming(false);

                            }}

                        >

                            Clear Selection

                        </button>

                    </div>

                </div>

            )}


            {hiddenSelected > 0 && (

                <div
                    className="alert alert-info"
                    role="status"
                >

                    {hiddenSelected} selected course(s) are hidden
                    by the current filters. They remain selected
                    and will be included in the confirmation.
                    Use Clear Selection to remove all selections.

                </div>

            )}


            {!loading
                && allCourses.length > 0
                && visibleCourses.length === 0
                && (

                    <div className="lfm-tree-empty-state">

                        No matching courses.
                        Change or reset your filters.

                    </div>

                )}


            {!loading
                && (!error || nodes.length > 0)
                && (
                    allCourses.length === 0
                    || visibleCourses.length > 0
                )
                && (

                    <CategoryTree

                        nodes={filteredNodes}

                        selected={selected}

                        assigned={assigned}

                        onToggleCourse={toggleCourse}

                        onToggleGroup={toggleGroup}

                        disabled={busy || !writable}

                    />

                )}


            {(confirming || result) && (

                <ActionDialog

                    title={
                        confirming
                            ? 'Confirm Course Assignment'
                            : 'Assignment Completed'
                    }

                    onClose={() => {

                        setConfirming(false);
                        setResult(null);
                        setError('');

                    }}

                    onConfirm={
                        confirming
                            ? assignCourses
                            : undefined
                    }

                    confirmLabel="Confirm Assignment"

                    busy={busy}

                    busyLabel="Assigning Courses..."

                    error={confirming ? error : ''}

                >

                    {confirming ? (

                        <>

                            <p>

                                You are about to assign
                                {' '}{selected.size} course(s) to
                                {' '}<strong>{staff.name}</strong>.
                                Previously unassigned courses
                                will be reactivated when eligible.
                                The virtual course catalogue
                                will remain unchanged.

                            </p>


                            <ul className="lfm-confirm-course-list">

                                {selectedCourses.map(course => (

                                    <li key={course.id}>

                                        {course.fullname}
                                        {' — '}
                                        {course.categorypath}

                                    </li>

                                ))}

                            </ul>

                        </>

                    ) : result && (

                        <>

                            <p>

                                {result.created.length}
                                {' '}new course(s) assigned to
                                {' '}{staff.name}.
                                {' '}{result.reactivated?.length || 0}
                                {' '}existing course(s) reactivated.

                            </p>


                            {result.created.length > 0 && (

                                <ul className="lfm-confirm-course-list">

                                    {result.created.map(course => (

                                        <li key={course.courseid}>

                                            {course.fullname}

                                            {course.shortname
                                                && ` — ${course.shortname}`}

                                        </li>

                                    ))}

                                </ul>

                            )}


                            {result.reactivated?.length > 0 && (

                                <div className="mt-2">

                                    <strong>Reactivated courses</strong>

                                    <ul>

                                        {result.reactivated.map(course => (

                                            <li key={course.courseid}>
                                                {course.fullname}
                                            </li>

                                        ))}

                                    </ul>

                                </div>

                            )}


                            {result.skipped.length > 0 && (

                                <p>

                                    {result.skipped.length}
                                    {' '}existing assignment(s)
                                    were skipped.

                                </p>

                            )}

                        </>

                    )}

                </ActionDialog>

            )}


            {!loading && allCourses.length > 0 && (

                <div className="lfm-assignment-footer">

                    <div

                        className="lfm-selection-summary"

                        aria-live="polite"

                    >

                        <strong>{selected.size}</strong>

                        <span>course(s) selected</span>

                    </div>


                    <button

                        type="button"

                        className="btn btn-primary lfm-inline-button"

                        disabled={
                            !writable
                            || selected.size === 0
                            || busy
                        }

                        onClick={() => {

                            setError('');
                            setResult(null);
                            setConfirming(true);

                        }}

                    >

                        <BookOpen size={18} />

                        Assign Courses ({selected.size})

                    </button>

                </div>

            )}

        </section>

    );

}


// Main Assign Courses page.

export default function AssignCourses({
    api,
    type,
    userid
}) {

    const [staff, setStaff] = useState(null);

    const [years, setYears] = useState([]);

    const [yearId, setYearId] = useState('');

    const [semesterId, setSemesterId] = useState('');

    const [loading, setLoading] = useState(true);

    const [busy, setBusy] = useState(false);

    const [error, setError] = useState('');


    useEffect(() => {

        let active = true;

        setLoading(true);
        setError('');

        Promise.all([

            api('staffdetails', {
                userid: Number(userid),
                type
            }),

            api('academic')

        ])

            .then(([staffData, academicData]) => {

                if (!active) return;

                setStaff(staffData);

                setYears(academicData.years);


                const currentYear = academicData.years.find(
                    year => Number(year.id) ===
                        Number(academicData.currentyearid)
                );


                setYearId(
                    currentYear
                        ? String(currentYear.id)
                        : ''
                );

                setSemesterId('');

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

    }, [api, type, userid]);


    return (

        <>

            <Breadcrumb

                title="Assign Courses"

                backPath={`/staff/${type}`}

            />


            <header className="lfm-page-header">

                <h1>Assign Courses</h1>

                <p>

                    Select virtual courses to assign to the
                    selected {roleSingular(type)}.

                </p>

            </header>


            {loading && (

                <Loading

                    message={
                        `Loading ${roleSingular(type)} information...`
                    }

                />

            )}


            {!loading && error && (

                <div

                    className="alert alert-danger"

                    role="alert"

                >

                    {error}

                </div>

            )}


            {!loading && !error && staff && (

                <div className="lfm-assign-page">


                    <StaffProfile
                        staff={staff}
                        type={type}
                    />


                    <AcademicFilters

                        years={years}

                        yearId={yearId}

                        semesterId={semesterId}

                        disabled={busy}

                        onYearChange={value => {

                            setYearId(value);
                            setSemesterId('');

                        }}

                        onSemesterChange={setSemesterId}

                    />


                    {yearId && semesterId ? (

                        <SemesterCourses

                            key={`${userid}:${yearId}:${semesterId}`}

                            api={api}

                            type={type}

                            staff={staff}

                            yearId={yearId}

                            semesterId={semesterId}

                            writable={
                                years.find(
                                    year => String(year.id) === yearId
                                )?.assignmentwritable === true
                            }

                            onBusyChange={setBusy}

                            onAssigned={coursecount => {

                                setStaff(previous => ({
                                    ...previous,
                                    coursecount
                                }));

                            }}

                        />

                    ) : (

                        <section className="lfm-assignment-panel">

                            <div className="lfm-tree-empty-state">

                                <FolderOpen

                                    size={44}

                                    className="text-primary"

                                />


                                <h3 className="h5">

                                    Select Academic Details

                                </h3>


                                <p className="text-muted mb-0">

                                    Choose an academic year
                                    and semester to view the
                                    available course catalogue.

                                </p>

                            </div>

                        </section>

                    )}

                </div>

            )}

        </>

    );

}