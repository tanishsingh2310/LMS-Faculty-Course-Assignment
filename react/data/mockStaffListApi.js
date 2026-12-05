import {
    previewApi as baseApi
} from './mockBulkApi.js';


const allowedPageSizes = [10, 20, 50, 100];

const allowedSortFields = [
    'name',
    'designation',
    'department',
    'school',
    'coursecount'
];


function compareText(a, b) {

    return String(a ?? '').localeCompare(
        String(b ?? ''),
        undefined,
        {
            sensitivity: 'base',
            numeric: true
        }
    );
}


function uniqueValues(rows, field) {

    return [...new Set(

        rows
            .map(row => String(row[field] ?? '').trim())
            .filter(Boolean)

    )].sort(compareText);
}


// Retrieve all pages of the existing mock staff API.
// This preserves the dynamically updated course counts.

async function getAllStaff(type) {

    const first = await baseApi('staff', {
        type,
        search: '',
        page: 0
    });

    const rows = [...first.rows];

    const pages = Math.ceil(
        first.total / first.pagesize
    );

    for (let page = 1; page < pages; page++) {

        const result = await baseApi('staff', {
            type,
            search: '',
            page
        });

        rows.push(...result.rows);
    }

    return rows;
}


async function staffListing(params) {

    const allRows = await getAllStaff(params.type);

    const search = String(
        params.search ?? ''
    ).trim().toLowerCase();

    const department = String(
        params.department ?? ''
    );

    const school = String(
        params.school ?? ''
    );

    const status = params.coursestatus || 'all';

    const sort = allowedSortFields.includes(params.sort)
        ? params.sort
        : 'name';

    const direction = params.direction === 'desc'
        ? -1
        : 1;

    const requestedSize = Number(params.pagesize);

    const pagesize = allowedPageSizes.includes(requestedSize)
        ? requestedSize
        : 20;


    // Filter options come from the entire staff type,
    // not just the current page.

    const filters = {
        departments: uniqueValues(allRows, 'department'),
        schools: uniqueValues(allRows, 'school')
    };


    // Search and filter before sorting or pagination.

    const filtered = allRows.filter(user => {

        const searchable = [
            user.name,
            user.designation,
            user.department,
            user.school
        ].join(' ').toLowerCase();

        if (!searchable.includes(search)) {
            return false;
        }

        if (
            department &&
            String(user.department ?? '').trim() !== department
        ) {
            return false;
        }

        if (
            school &&
            String(user.school ?? '').trim() !== school
        ) {
            return false;
        }

        const count = Number(user.coursecount || 0);

        if (status === 'with' && count === 0) {
            return false;
        }

        if (status === 'without' && count > 0) {
            return false;
        }

        return true;
    });


    filtered.sort((a, b) => {

        const comparison = sort === 'coursecount'
            ? Number(a.coursecount) - Number(b.coursecount)
            : compareText(a[sort], b[sort]);

        return comparison
            ? comparison * direction
            : Number(a.id) - Number(b.id);
    });


    const total = filtered.length;

    const lastPage = Math.max(
        0,
        Math.ceil(total / pagesize) - 1
    );

    const page = Math.min(
        Math.max(0, Math.floor(Number(params.page) || 0)),
        lastPage
    );


    return {
        rows: filtered.slice(
            page * pagesize,
            (page + 1) * pagesize
        ),
        total,
        page,
        pagesize,
        filters
    };
}


export async function previewApi(action, params = {}) {

    if (action === 'staff') {
        return staffListing(params);
    }

    return baseApi(action, params);
}