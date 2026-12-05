export function cataloguePath(

    yearId = '',

    semesterId = '',

    includeArchived = false,

    page = '/courses'

) {

    const params = new URLSearchParams();

    if (yearId) {

        params.set('year', String(yearId));
    }

    if (semesterId) {

        params.set('semester', String(semesterId));
    }

    if (includeArchived) {

        params.set('archived', '1');
    }

    const query = params.toString();

    return query

        ? `${page}?${query}`

        : page;
}