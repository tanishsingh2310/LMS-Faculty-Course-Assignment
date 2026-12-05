export const ROLE_LABELS = Object.freeze({
    visiting: 'Visiting Faculty',
    lab: 'Laboratory Instructors / Assistants / Technicians',
    teaching: 'Teaching Staff'
});

const SINGULAR = Object.freeze({
    visiting: 'Visiting Faculty member',
    lab: 'Laboratory Instructor / Assistant / Technician',
    teaching: 'Teaching Staff member'
});

export function roleLabel(type) {
    return ROLE_LABELS[type] || 'Instructor';
}

export function roleSingular(type) {
    return SINGULAR[type] || 'Instructor';
}