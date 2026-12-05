// ==================================================
// COURSE OVERVIEW
// Shared validation and summary generation
// ==================================================

export const MAX_OVERVIEW_LENGTH = 10000;


// Normalize overview text while preserving line breaks.

export function normaliseOverview(value) {
    return String(value ?? '')
        .replace(/\r\n?/g, '\n')
        .trim();
}


// Validate a required course overview.

export function validateOverview(value) {

    const overview = normaliseOverview(value);

    if (!overview) {
        throw new Error('Enter the course overview.');
    }

    if (overview.length > MAX_OVERVIEW_LENGTH) {
        throw new Error(
            `Course overview must not exceed ${
                MAX_OVERVIEW_LENGTH
            } characters.`
        );
    }

    return overview;
}


// Escape text before placing it inside HTML.

export function escapeHtml(value) {

    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}


// Generate the intended LearningPlex HTML course summary.
//
// This is used by the local mock assignment API.
// The production PHP backend will independently
// generate and validate the actual summary.

export function generateCourseSummary(
    instructorName,
    overview
) {

    const safeName = escapeHtml(instructorName);

    const safeOverview = escapeHtml(
        validateOverview(overview)
    ).replace(/\n/g, '<br>');

    return (
        '<p><strong>Course Instructor:</strong> '
        + safeName
        + '</p>'
        + '<p><strong>Course Overview:</strong> '
        + safeOverview
        + '</p>'
    );
}