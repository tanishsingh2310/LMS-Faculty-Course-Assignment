import React, { useState, useEffect } from 'react';

import {
    Search,
    UserRound,
    BookOpen,
    UsersRound
} from 'lucide-react';

import Breadcrumb from '../components/Breadcrumb';

import {
    TableControls,
    SortableHeader,
    Pagination
} from '../components/TableControls';

import { navigate } from '../utils/navigation';

import {
    ROLE_LABELS,
    roleSingular
} from '../utils/roleLabels';


const staffTypes = {

    visiting: {
        title: ROLE_LABELS.visiting,
        description:
            'View visiting faculty members and manage their course assignments.'
    },

    lab: {
        title: ROLE_LABELS.lab,
        description:
            'View laboratory instructors, assistants and technicians and manage their course assignments.'
    },

    teaching: {
        title: ROLE_LABELS.teaching,
        description:
            'View teaching staff and manage their course assignments.'
    }

};


const DEFAULT_QUERY = {

    search: '',
    department: '',
    school: '',
    coursestatus: 'all',
    sort: 'name',
    direction: 'asc',
    page: 0,
    pagesize: 20

};


const columns = [

    { label: 'Name', field: 'name' },

    { label: 'Designation', field: 'designation' },

    { label: 'Department', field: 'department' },

    { label: 'Branch / School', field: 'school' },

    { label: 'Courses Assigned', field: 'coursecount' }

];


function filterOptions(label, values = []) {

    return [

        { value: '', label },

        ...values.map(value => ({
            value,
            label: value
        }))

    ];

}


export default function StaffList({ api, type }) {

    const config = staffTypes[type];

    const roleNoun = count =>
        count === 1
            ? roleSingular(type)
            : config.title;


    const [query, setQuery] = useState({
        ...DEFAULT_QUERY
    });

    const [rows, setRows] = useState([]);

    const [total, setTotal] = useState(0);

    const [currentPage, setCurrentPage] = useState(0);

    const [options, setOptions] = useState({
        departments: [],
        schools: []
    });

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState('');


    function updateQuery(values) {

        setQuery(previous => ({
            ...previous,
            ...values,
            page: 0
        }));

    }


    function resetFilters() {

        setQuery({
            ...DEFAULT_QUERY
        });

    }


    useEffect(() => {

        let active = true;

        setLoading(true);
        setError('');

        const timer = setTimeout(async () => {

            try {

                const data = await api('staff', {
                    type,
                    ...query
                });

                if (!active) return;

                setRows(data.rows);
                setTotal(data.total);

                setCurrentPage(
                    data.page ?? query.page
                );

                setOptions(data.filters || {});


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

                }

            } catch (err) {

                if (active) {
                    setError(err.message);
                }

            } finally {

                if (active) {
                    setLoading(false);
                }

            }

        }, 200);

        return () => {

            active = false;
            clearTimeout(timer);

        };

    }, [api, type, query]);


    const filters = [

        {
            key: 'department',
            label: 'Department',
            value: query.department,

            options: filterOptions(
                'All Departments',
                options.departments
            ),

            onChange: department =>
                updateQuery({ department })
        },

        {
            key: 'school',
            label: 'Branch / School',
            value: query.school,

            options: filterOptions(
                'All Branches / Schools',
                options.schools
            ),

            onChange: school =>
                updateQuery({ school })
        },

        {
            key: 'coursestatus',
            label: 'Course Status',
            value: query.coursestatus,

            options: [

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

            onChange: coursestatus =>
                updateQuery({ coursestatus })
        }

    ];


    return (

        <>

            <Breadcrumb title={config.title} />


            <header className="lfm-page-header">

                <h1>
                    {config.title}
                </h1>

                <p className="text-muted">
                    {config.description}
                </p>

            </header>


            <section className="card lfm-staff-panel">

                <div className="card-body lfm-table-toolbar">

                    <div>

                        <h2 className="h5 lfm-section-title">

                            <UsersRound size={21} />

                            {config.title}

                        </h2>


                        <p

                            className="text-muted small mb-0"

                            aria-live="polite"

                        >

                            {loading

                                ? `Loading ${config.title}...`

                                : error

                                    ? `Unable to load ${config.title}`

                                    : `${total} ${roleNoun(total)} found`

                            }

                        </p>

                    </div>

                </div>


                <TableControls

                    search={query.search}

                    onSearch={search =>
                        updateQuery({ search })
                    }

                    placeholder={
                        `Search ${config.title}...`
                    }

                    filters={filters}
                    filtersDisabled={loading}

                    pageSize={query.pagesize}

                    onPageSize={pagesize =>
                        updateQuery({ pagesize })
                    }

                    onReset={resetFilters}

                />


                {loading && (

                    <div

                        className="lfm-loading text-muted"

                        role="status"

                    >

                        <span

                            className="
                                spinner-border
                                spinner-border-sm
                            "

                            aria-hidden="true"

                        />

                        Loading {config.title}...

                    </div>

                )}


                {!loading && error && (

                    <div

                        className="alert alert-danger m-3"

                        role="alert"

                    >

                        {error}

                    </div>

                )}


                {!loading && !error && (

                    <>

                        <div className="table-responsive">

                            <table className="
                                table
                                table-hover
                                align-middle
                                mb-0
                                lfm-staff-table
                            ">

                                <thead>

                                    <tr>

                                        {columns.map(column => (

                                            <SortableHeader

                                                key={column.field}

                                                label={column.label}

                                                field={column.field}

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
                                            Actions
                                        </th>

                                    </tr>

                                </thead>


                                <tbody>

                                    {rows.map(user => (

                                        <tr key={user.id}>

                                            <td>

                                                <div className="lfm-person">

                                                    <div className="
                                                        lfm-avatar
                                                        border
                                                        text-primary
                                                    ">

                                                        <UserRound size={19} />

                                                    </div>

                                                    <strong>
                                                        {user.name}
                                                    </strong>

                                                </div>

                                            </td>


                                            <td>
                                                {user.designation || '—'}
                                            </td>


                                            <td>
                                                {user.department || '—'}
                                            </td>


                                            <td>
                                                {user.school || '—'}
                                            </td>


                                            <td>

                                                <span className="
                                                    lfm-course-count
                                                    border
                                                ">

                                                    {user.coursecount ?? 0}

                                                </span>

                                            </td>


                                            <td>

                                                <button

                                                    type="button"

                                                    className="
                                                        btn
                                                        btn-primary
                                                        btn-sm
                                                        lfm-inline-button
                                                    "

                                                    aria-label={
                                                        `Assign courses to ${user.name}`
                                                    }

                                                    onClick={() => navigate(
                                                        `/staff/${type}/${user.id}/assign`
                                                    )}

                                                >

                                                    <BookOpen size={15} />

                                                    Assign Courses

                                                </button>

                                            </td>

                                        </tr>

                                    ))}


                                    {!rows.length && (

                                        <tr>

                                            <td

                                                colSpan={6}

                                                className="lfm-empty text-muted"

                                            >

                                                <Search size={28} />


                                                <p className="mt-2 mb-0">

                                                    No matching {config.title} found.

                                                </p>


                                                <button

                                                    type="button"

                                                    className="
                                                        btn
                                                        btn-outline-secondary
                                                        btn-sm
                                                        mt-3
                                                    "

                                                    onClick={resetFilters}

                                                >

                                                    Reset Filters

                                                </button>

                                            </td>

                                        </tr>

                                    )}

                                </tbody>

                            </table>

                        </div>


                        <Pagination

                            page={currentPage}

                            pageSize={query.pagesize}

                            total={total}

                            noun={roleNoun(total)}

                            onPage={page =>
                                setQuery(previous => ({
                                    ...previous,
                                    page
                                }))
                            }

                        />

                    </>

                )}

            </section>

        </>

    );

}
