// Shared filtering and ordering for complete, already-loaded datasets.
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
export function compareValues(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return collator.compare(String(a ?? ''), String(b ?? ''));
}
export function matchesSearch(search, ...values) {
    const terms = String(search ?? '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const haystack = values.map(v => String(v ?? '')).join(' ').toLocaleLowerCase();
    return terms.every(term => haystack.includes(term));
}
export function optionsFor(rows, field, label) {
    const values = [...new Set(rows.map(row => String(row[field] ?? '').trim()).filter(Boolean))];
    return [{ value: '', label }, ...values.sort(compareValues).map(value => ({ value, label: value }))];
}
export function option(value, label) { return { value, label }; }
export function equalsFilter(value, filter) {
    return !filter || String(value ?? '').trim() === filter;
}
export function sortedRows(rows, field, direction = 'asc') {
    const sign = direction === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => sign * compareValues(a[field], b[field]) || compareValues(a.id ?? a.row ?? a.courseid, b.id ?? b.row ?? b.courseid));
}
export function pageRows(rows, page, pageSize) {
    const currentPage = Math.min(Math.max(0, page), Math.max(0, Math.ceil(rows.length / pageSize) - 1));
    return { page: currentPage, rows: rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize) };
}
// A category filter includes its entire descendant subtree.
export function categoryOptions(nodes) {
    const result = [option('', 'All Categories')];
    function visit(items, parents = []) {
        for (const node of sortedRows(items, 'name')) {
            const path = [...parents, node.name];
            result.push(option(String(node.id), path.join(' / ')));
            visit(node.children || [], path);
        }
    }
    visit(nodes);
    return result;
}
export function filterCourseTree(nodes, { search = '', category = '', sort = 'name-asc', predicate = () => true } = {}) {
    const categoryDescending = sort === 'category-desc';
    const courseDirection = sort.endsWith('-desc') && !categoryDescending ? 'desc' : 'asc';
    const field = sort.startsWith('count-') ? 'assignmentcount' : sort.startsWith('created-') ? 'timecreated' : 'fullname';
    function visit(items, parents = [], parentMatched = !category) {
        return sortedRows(items, 'name', categoryDescending ? 'desc' : 'asc').map(node => {
            const path = [...parents, node.name];
            const matched = parentMatched || String(node.id) === category;
            const courses = matched ? (node.courses || []).filter(course => predicate(course) && matchesSearch(search, course.fullname, course.overview, course.categorypath, path.join(' / '))) : [];
            return { ...node, courses: sortedRows(courses, field, courseDirection), children: visit(node.children || [], path, matched) };
        }).filter(node => node.courses.length || node.children.length);
    }
    return visit(nodes);
}
export const treeSortOptions = [
    option('name-asc', 'Course Name A–Z'), option('name-desc', 'Course Name Z–A'),
    option('category-asc', 'Category A–Z'), option('category-desc', 'Category Z–A')
];
