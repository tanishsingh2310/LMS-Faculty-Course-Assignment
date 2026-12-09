import {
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
