export function createFacultyApi(root) {

    const endpoint = root.dataset.endpoint;

    const sesskey = root.dataset.sesskey;

    const pageslug = root.dataset.pageslug;

    if (!endpoint || !sesskey || !pageslug) {
        throw new Error(
            'Faculty & Course Assignment configuration is incomplete.'
        );
    }

    const url = new URL(
        endpoint,
        window.location.href
    );

    if (url.origin !== window.location.origin) {
        throw new Error(
            'Invalid LearningPlex API endpoint.'
        );
    }

    return async function api(action, params = {}) {

        const body = new FormData();

        body.append('action', action);

        body.append('sesskey', sesskey);

        body.append('pageslug', pageslug);

        const jsonParams = {};

        for (const [key, value] of Object.entries(params)) {

            if (value instanceof File) {

                body.append(
                    key,
                    value,
                    value.name
                );

            } else {

                jsonParams[key] = value;
            }
        }

        body.append(
            'params',
            JSON.stringify(jsonParams)
        );

        let response;

        try {

            response = await fetch(url.href, {

                method: 'POST',

                credentials: 'same-origin',

                cache: 'no-store',

                headers: {
                    Accept: 'application/json'
                },

                body
            });

        } catch {

            throw new Error(
                'Unable to connect to the LearningPlex server.'
            );
        }

        if (
            response.redirected
            || response.status === 401
        ) {

            throw new Error(
                'Your LearningPlex session may have expired. '
                + 'Reload the LMS page and sign in again.'
            );
        }

        let payload;

        try {

            payload = await response.json();

        } catch {

            if (response.status === 413) {

                throw new Error(
                    'The uploaded files exceed the server upload limit.'
                );
            }

            if (response.status === 403) {

                throw new Error(
                    'Access denied or LearningPlex session expired.'
                );
            }

            throw new Error(
                'LearningPlex returned an invalid response. '
                + 'Check the server error logs.'
            );
        }

        if (
            payload?.success === false
            && typeof payload.message === 'string'
        ) {

            throw new Error(payload.message);
        }

        if (!response.ok || payload?.success !== true) {

            throw new Error(
                `Faculty & Course Assignment request failed (HTTP ${response.status}).`
            );
        }

        return payload.data;
    };
}