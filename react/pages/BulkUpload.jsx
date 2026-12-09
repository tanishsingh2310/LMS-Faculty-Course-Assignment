import { useCascadingFilters } from '../utils/useCascadingFilters.js';
import React, {
    useState,
    useRef
} from 'react';
import {
    Upload,
    Download,
    FileSpreadsheet,
    FileArchive,
    FileCheck2,
    CheckCircle2,
    AlertCircle,
    BookOpen,
    X,
    ClipboardList,
    ImageOff,
    Images
} from 'lucide-react';
import Breadcrumb from '../components/Breadcrumb';
import ActionDialog from '../components/ActionDialog';
import { navigate } from '../utils/navigation';
import { cataloguePath } from '../utils/catalogueRoutes';
import {
    MAX_OVERVIEW_LENGTH
} from '../utils/courseOverview';
import './BulkUpload.css';
import './CourseOverview.css';
import { TableControls, SortableHeader, Pagination } from '../components/TableControls';
import { matchesSearch, optionsFor, option, equalsFilter, sortedRows, pageRows } from '../utils/listTools';

// ==================================================
// CSV DOWNLOAD HELPERS
// ==================================================
function csvCell(value) {
    let text = String(value ?? '');
    // Reduce spreadsheet formula injection risk.
    if (
        /^\s*[=+\-@＝＋－＠]/.test(text)
        || /^[\t\r\n]/.test(text)
    ) {
        text = "'" + text;
    }
    return `"${text.replace(/"/g, '""')}"`;
}
function downloadCsv(filename, rows) {
    const csv = rows.map(
        row => row.map(csvCell).join(',')
    ).join('\r\n');
    const blob = new Blob(
        ['\uFEFF', csv],
        { type: 'text/csv;charset=utf-8;' }
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(
        () => URL.revokeObjectURL(url),
        1000
    );
}
// ==================================================
// FILE SIZE DISPLAY
// ==================================================
function formatFileSize(size) {
    if (size >= 1024 * 1024) {
        return `${
            (size / (1024 * 1024)).toFixed(2)
        } MB`;
    }
    return `${
        Math.max(1, Math.ceil(size / 1024))
    } KB`;
}
// ==================================================
// REUSABLE FILE UPLOAD COMPONENT
// ==================================================
function FileUpload({
    id,
    title,
    description,
    extension,
    limit,
    icon: Icon,
    file,
    onChange,
    disabled
}) {
    const inputRef = useRef(null);
    const [dragging, setDragging] = useState(false);
    function handleDrop(event) {
        event.preventDefault();
        setDragging(false);
        if (disabled) return;
        const dropped = event.dataTransfer.files;
        if (dropped.length !== 1) {
            onChange(null, 'Select exactly one file.');
            return;
        }
        if (inputRef.current) {
            inputRef.current.value = '';
        }
        onChange(dropped[0]);
    }
    return (
        <div
            className={
                `lfm-bulk-file ${
                    dragging ? 'lfm-bulk-dragging' : ''
                }`
            }
            onDragOver={event => {
                event.preventDefault();
                if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
        >
            <div className="lfm-bulk-file-icon">
                <Icon size={36} strokeWidth={1.7} />
            </div>
            <h3>{title}</h3>
            <p>{description}</p>
            {file ? (
                <div className="lfm-selected-file">
                    <CheckCircle2 size={20} />
                    <div className="lfm-selected-file-info">
                        <strong>{file.name}</strong>
                        <span>
                            {formatFileSize(file.size)}
                        </span>
                    </div>
                    <button
                        type="button"
                        className="btn btn-outline-secondary btn-sm"
                        aria-label={`Remove ${file.name}`}
                        disabled={disabled}
                        onClick={() => {
                            if (inputRef.current) {
                                inputRef.current.value = '';
                            }
                            onChange(null);
                        }}
                    >
                        <X size={16} />
                    </button>
                </div>
            ) : (
                <div className="lfm-bulk-file-hint">
                    Drag and drop your file here
                </div>
            )}
            <button
                type="button"
                className="btn btn-outline-secondary lfm-inline-button"
                disabled={disabled}
                aria-label={`${file ? 'Change' : 'Browse'} ${title}`}
                onClick={() => inputRef.current?.click()}
            >
                <Upload size={16} />
                {file ? 'Change File' : 'Browse Files'}
            </button>
            <input
                ref={inputRef}
                id={id}
                type="file"
                hidden
                accept={extension}
                disabled={disabled}
                onChange={event => {
                    const selected = event.target.files?.[0];
                    event.target.value = '';
                    if (selected) onChange(selected);
                }}
            />
            <small className="text-muted">
                {extension.toUpperCase()} format · {limit}
            </small>
        </div>
    );
}
// ==================================================
// SUMMARY CARDS
// ==================================================
function SummaryCards({ items }) {
    return (
        <div className="lfm-bulk-summary-grid">
            {items.map(item => (
                <div
                    key={item.label}
                    className="lfm-bulk-summary-card"
                >
                    <span>{item.label}</span>
                    <strong className={item.className || ''}>
                        {item.value}
                    </strong>
                </div>
            ))}
        </div>
    );
}
// ==================================================
// STATUS CONFIGURATION
// ==================================================
const statuses = {
    ready: {
        label: 'Ready',
        className: 'text-success'
    },
    duplicate: {
        label: 'Duplicate',
        className: 'text-warning'
    },
    invalid: {
        label: 'Invalid',
        className: 'text-danger'
    },
    imported: {
        label: 'Imported',
        className: 'text-success'
    },
    skipped: {
        label: 'Skipped',
        className: 'text-muted'
    },
    failed: {
        label: 'Failed',
        className: 'text-danger'
    }
};
// ==================================================
// COURSE OVERVIEW TABLE CELL
// ==================================================
function OverviewCell({ row }) {
    const overview = row.overview || '';
    return (
        <div className="lfm-bulk-overview-cell">
            {overview ? (
                <details>
                    <summary>
                        View Course Overview
                    </summary>
                    <div className="lfm-bulk-overview-text">
                        {overview}
                    </div>
                </details>
            ) : (
                <span className="text-muted">
                    No overview provided
                </span>
            )}
            <small className={
                row.overviewstatus === 'Valid'
                    ? 'text-success'
                    : 'text-danger'
            }>
                {row.overviewstatus === 'Valid'
                    ? 'Valid overview'
                    : 'Invalid overview'}
            </small>
            {row.overviewerror && (
                <small className="text-danger">
                    {row.overviewerror}
                </small>
            )}
        </div>
    );
}
// ==================================================
// VALIDATION / IMPORT RESULTS TABLE
// ==================================================
function ResultsTable({ rows, mode }) {
    const defaults = { search: '', status: '', category: '', image: '', overview: '', sort: 'row', direction: 'asc', page: 0, pagesize: 20 };
    const [query, setQuery] = useState(defaults);
    const updateQuery = values => setQuery(previous => ({ ...previous, ...values, page: 0 }));
    const availableStatuses = mode === 'import' ? ['imported', 'skipped', 'failed'] : ['ready', 'duplicate', 'invalid'];
    const dataRows = rows.map(row => ({ ...row, categorylabel: row.categorypath ? `${row.categoryid} — ${row.categorypath}` : `${row.categoryid || '—'} — Category unavailable` }));
    const facet = useCascadingFilters(

        query,

        setQuery,

        [

            {

                key: 'status',

                label: 'Record Status',

                all: '',

                options: [

                    option('', 'All Records'),

                    ...availableStatuses.map(

                        status => option(

                            status,

                            statuses[status].label

                        )

                    )

                ]

            },

            {

                key: 'category',

                label: 'Category',

                all: '',

                options: r => optionsFor(

                    r,

                    'categorylabel',

                    'All Categories'

                )

            },

            {

                key: 'image',

                label: 'Image Status',

                all: '',

                options: r => optionsFor(

                    r,

                    'imagestatus',

                    'All Images'

                )

            },

            {

                key: 'overview',

                label: 'Overview Status',

                all: '',

                options: r => optionsFor(

                    r,

                    'overviewstatus',

                    'All Overviews'

                )

            }

        ],

        q => dataRows.filter(row =>

            matchesSearch(

                q.search,

                row.row,

                row.fullname,

                row.overview,

                row.categorylabel,

                row.imagename,

                row.imagestatus,

                row.overviewstatus,

                row.overviewerror,

                row.status,

                row.message

            )

            && equalsFilter(row.status, q.status)

            && equalsFilter(row.categorylabel, q.category)

            && equalsFilter(row.imagestatus, q.image)

            && equalsFilter(row.overviewstatus, q.overview)

        )

    );


    const filtered = sortedRows(

        facet.result,

        query.sort,

        query.direction

    );


    const paged = pageRows(

        filtered,

        facet.query.page,

        query.pagesize

    );


    const filters = facet.controls;


    const columns = [ ['Record','row'], ['Course Full Name','fullname'], ['Category','categorylabel'], ['Course Overview','overview'], ['Image','imagename'], ['Status','status'], ['Details','message'] ];
    return (
        <>
            <TableControls search={query.search} onSearch={search => updateQuery({ search })}
                placeholder="Search courses, overviews, images or errors..." filters={filters}
                pageSize={query.pagesize} onPageSize={pagesize => updateQuery({ pagesize })}
                onReset={() => setQuery({ ...defaults })} />
            <p className="text-muted small mb-2" role="status">{filtered.length} of {rows.length} records match. Filters affect display only, not import eligibility or downloaded reports.</p>
            <div className="lfm-bulk-table-wrapper">
                <div className="table-responsive">
                    <table className="
                        table
                        table-hover
                        lfm-staff-table
                        lfm-bulk-table
                        mb-0
                    ">
                        <thead>
                            <tr>
                                {columns.map(([label, field]) => <SortableHeader key={field} label={label} field={field} sortKey={query.sort} direction={query.direction} onSort={(sort, direction) => updateQuery({ sort, direction })} />)}
                            </tr>
                        </thead>
                        <tbody>
                            {paged.rows.map(row => {
                                const status =
                                    statuses[row.status] || {
                                        label: row.status,
                                        className: 'text-muted'
                                    };
                                return (
                                    <tr key={row.row}>
                                        <td>{row.row}</td>
                                        <td>
                                            <strong>
                                                {row.fullname || '—'}
                                            </strong>
                                        </td>
                                        <td>
                                            <div className="lfm-bulk-category">
                                                <strong>
                                                    ID: {row.categoryid || '—'}
                                                </strong>
                                                <small>
                                                    {row.categorypath
                                                        || 'Category unavailable'}
                                                </small>
                                            </div>
                                        </td>
                                        {/* NEW: Overview validation */}
                                        <td>
                                            <OverviewCell row={row} />
                                        </td>
                                        <td>
                                            <div className="lfm-bulk-image-info">
                                                <span>{row.imagename}</span>
                                                <small className={
                                                    row.imagestatus === 'Found'
                                                        ? 'text-success'
                                                        : 'text-danger'
                                                }>
                                                    {row.imagestatus}
                                                </small>
                                            </div>
                                        </td>
                                        <td>
                                            <span className={
                                                `lfm-import-status ${
                                                    status.className
                                                }`
                                            }>
                                                {status.label}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="lfm-bulk-message">
                                                {row.message}
                                                {row.catalogueid && (
                                                    <div className="text-muted small">
                                                        Catalogue ID: {row.catalogueid}
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            {!filtered.length && (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="lfm-empty"
                                    >
                                        No matching records.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
            <Pagination page={paged.page} pageSize={query.pagesize} total={filtered.length} onPage={page => setQuery(previous => ({ ...previous, page }))} />
        </>
    );
}
// ==================================================
// GENERAL WARNINGS
// ==================================================
function Warnings({ warnings = [] }) {
    if (!warnings.length) return null;
    return (
        <div className="alert alert-warning">
            <details>
                <summary>
                    {warnings.length} warning(s) — View details
                </summary>
                <ul className="lfm-bulk-warning-list">
                    {warnings.map((warning, index) => (
                        <li key={index}>
                            {warning}
                        </li>
                    ))}
                </ul>
            </details>
        </div>
    );
}
// ==================================================
// IMAGE MATCHING DETAIL PANEL
// ==================================================
function ImageIssue({
    title,
    description,
    entries,
    type,
    icon: Icon,
    note
}) {
    if (!entries?.length) return null;
    return (
        <div className={`alert alert-${type}`}>
            <div className="lfm-feedback-row">
                <Icon size={23} />
                <div className="lfm-matching-detail">
                    <strong>
                        {title} ({entries.length})
                    </strong>
                    <p>{description}</p>
                    <ul className="lfm-matching-file-list">
                        {entries.map(entry => {
                            const item = typeof entry === 'string'
                                ? { name: entry }
                                : entry;
                            return (
                                <li key={item.name}>
                                    <strong>{item.name}</strong>
                                    {item.message && (
                                        <div>{item.message}</div>
                                    )}
                                    {typeof item.required === 'boolean' && (
                                        <small>
                                            {item.required
                                                ? 'Required by CSV'
                                                : 'Unused image'}
                                        </small>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    <small>{note}</small>
                </div>
            </div>
        </div>
    );
}
// ==================================================
// BIDIRECTIONAL COURSE / IMAGE MATCHING REPORT
// ==================================================
function ImageMatchingReport({ data }) {
    if (!data) return null;
    return (
        <section className="lfm-image-matching-panel">
            <div className="lfm-academic-heading">
                <div className="lfm-academic-icon">
                    <Images size={25} />
                </div>
                <div>
                    <h2>Course &amp; Image Matching</h2>
                    <p>
                        Verify CSV course names against PNG
                        filenames in both directions.
                    </p>
                </div>
            </div>
            <SummaryCards items={[
                {
                    label: 'CSV Records',
                    value: data.csvrecords
                },
                {
                    label: 'Required Unique Images',
                    value: data.expectedimages
                },
                {
                    label: 'ZIP Images',
                    value: data.zipimages
                },
                {
                    label: 'Matched Images',
                    value: data.matched
                },
                {
                    label: 'Valid Matched Images',
                    value: data.valid,
                    className: 'text-success'
                },
                {
                    label: 'Missing Images',
                    value: data.missing,
                    className: data.missing
                        ? 'text-danger'
                        : ''
                },
                {
                    label: 'Unused Images',
                    value: data.unused,
                    className: data.unused
                        ? 'text-warning'
                        : ''
                },
                {
                    label: 'Invalid ZIP Images',
                    value: data.invalid,
                    className: data.invalid
                        ? 'text-danger'
                        : ''
                }
            ]} />
            {data.perfectmatch && (
                <div className="alert alert-success">
                    <div className="lfm-feedback-row">
                        <CheckCircle2 size={23} />
                        <div className="lfm-matching-detail">
                            <strong>
                                All course images match successfully.
                            </strong>
                            <p className="mb-0">
                                Every required image is available and valid.
                                No extra images were found.
                                Review the course and overview validation
                                results separately before importing.
                            </p>
                        </div>
                    </div>
                </div>
            )}
            <ImageIssue
                title="Missing Images"
                description="These images are required by the CSV but are missing from the ZIP."
                entries={data.missingimages}
                type="danger"
                icon={ImageOff}
                note="Courses with missing images cannot be imported."
            />
            <ImageIssue
                title="Unused Images"
                description="These ZIP images have no corresponding course name in the CSV."
                entries={data.unusedimages}
                type="warning"
                icon={AlertCircle}
                note="Extra images will be ignored during the import."
            />
            <ImageIssue
                title="Invalid Images"
                description="These images failed PNG validation or could not be decoded."
                entries={data.invalidimages}
                type="danger"
                icon={AlertCircle}
                note="Courses using invalid images cannot be imported."
            />
            {data.emptynames > 0 && (
                <div className="alert alert-danger">
                    {data.emptynames} CSV record(s) contain
                    an empty course full name.
                </div>
            )}
            {data.csvrecords - data.emptynames >
                data.expectedimages && (
                <div className="alert alert-info">
                    Some CSV records share the same course name.
                    Courses with the same name in different
                    LearningPlex categories may reuse the same PNG.
                    Duplicate courses in the same category
                    will still be rejected.
                </div>
            )}
            <div className="lfm-image-matching-note">
                <small>
                    Image matching uses the complete filename,
                    including spaces, capitalization and the
                    .png extension. Course overviews do not
                    affect image filename matching.
                </small>
            </div>
        </section>
    );
}
// ==================================================
// DOWNLOAD VALIDATION / IMPORT REPORT
// ==================================================
function downloadReport(rows, filename) {
    downloadCsv(filename, [
        [
            'record',
            'categoryid',
            'categorypath',
            'fullname',
            'overview',
            'overviewstatus',
            'overviewerror',
            'imagename',
            'imagestatus',
            'status',
            'details',
            'catalogueid'
        ],
        ...rows.map(row => [
            row.row,
            row.categoryid,
            row.categorypath,
            row.fullname,
            row.overview,
            row.overviewstatus,
            row.overviewerror,
            row.imagename,
            row.imagestatus,
            row.status,
            row.message,
            row.catalogueid || ''
        ])
    ]);
}
// ==================================================
// DOWNLOAD IMAGE MATCHING REPORT
// ==================================================
function downloadImageReport(data) {
    if (!data) return;
    const rows = [
        ['filename', 'status', 'details']
    ];
    for (const name of data.missingimages) {
        rows.push([
            name,
            'missing',
            'Required by CSV but missing from ZIP'
        ]);
    }
    for (const name of data.unusedimages) {
        rows.push([
            name,
            'unused',
            'Present in ZIP but not listed in CSV'
        ]);
    }
    for (const image of data.invalidimages) {
        rows.push([
            image.name,
            'invalid',
            image.message
        ]);
    }
    if (data.emptynames > 0) {
        rows.push([
            '',
            'invalid',
            `${data.emptynames} CSV record(s) have no course name`
        ]);
    }
    if (data.perfectmatch) {
        rows.push([
            '',
            'success',
            'All required images match and are valid'
        ]);
    }
    downloadCsv(
        'learningplex-course-image-matching-report.csv',
        rows
    );
}
// ==================================================
// MAIN BULK UPLOAD PAGE
// ==================================================
export default function BulkUpload({
    api,
    initialYearId = '',
    initialSemesterId = '',
    initialArchived = false
}) {
    const [csv, setCsv] = useState(null);
    const [zip, setZip] = useState(null);
    const [preview, setPreview] = useState(null);
    const [result, setResult] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [showCompletion, setShowCompletion] = useState(false);
    const backPath = cataloguePath(
        initialYearId,
        initialSemesterId,
        initialArchived
    );
    function clearResults() {
        setPreview(null);
        setResult(null);
        setShowCompletion(false);
        setConfirming(false);
        setError('');
    }
// ==================================================
// FILE SELECTION
// ==================================================
    function selectFile(type, file, customError = '') {
        if (busy) return;
        clearResults();
        const setter = type === 'csv'
            ? setCsv
            : setZip;
        if (customError) {
            setter(null);
            setError(customError);
            return;
        }
        if (!file) {
            setter(null);
            return;
        }
        const extension = type === 'csv'
            ? '.csv'
            : '.zip';
        const maxSize = type === 'csv'
            ? 1 * 1024 * 1024
            : 50 * 1024 * 1024;
        if (!file.name.toLowerCase().endsWith(extension)) {
            setter(null);
            setError(
                `Select a valid ${extension} file.`
            );
            return;
        }
        if (!file.size) {
            setter(null);
            setError('The selected file is empty.');
            return;
        }
        if (file.size > maxSize) {
            setter(null);
            setError(
                `${file.name} exceeds the `
                + `${maxSize / (1024 * 1024)} MB limit.`
            );
            return;
        }
        setter(file);
    }
// ==================================================
// DOWNLOAD UPDATED CSV TEMPLATE
// ==================================================
    function downloadTemplate() {
        downloadCsv(
            'learningplex-course-import-template.csv',
            [
                [
                    'categoryid',
                    'fullname',
                    'overview'
                ]
            ]
        );
    }
// ==================================================
// DOWNLOAD CATEGORY REFERENCE
// ==================================================
    async function downloadCategories() {
        if (busy) return;
        setBusy('categories');
        setError('');
        try {
            const response = await api(
                'bulkcategories'
            );
            downloadCsv(
                'learningplex-category-reference.csv',
                [
                    [
                        'categoryid',
                        'academic_year',
                        'semester',
                        'category_path'
                    ],
                    ...response.categories.filter(category => category.cataloguewritable === true).map(category => [
                        category.categoryid,
                        category.yearname,
                        category.semestername,
                        category.path
                    ])
                ]
            );
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy('');
        }
    }
// ==================================================
// VALIDATE FILES
// ==================================================
    async function validateFiles() {
        if (busy || !csv || !zip) return;
        setBusy('validation');
        clearResults();
        try {
            const response = await api(
                'bulkvalidate',
                { csv, zip }
            );
            setPreview(response);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy('');
        }
    }
// ==================================================
// IMPORT VALID RECORDS
// ==================================================
    async function importCourses() {
        if (
            busy
            || !preview
            || !confirming
        ) return;
        const rowids = preview.rows
            .filter(row => row.status === 'ready')
            .map(row => row.row);
        if (!rowids.length) return;
        setBusy('import');
        setError('');
        try {
            const response = await api(
                'bulkimport',
                {
                    csv,
                    zip,
                    rowids
                }
            );
            setResult(response);
            setShowCompletion(true);
            setPreview(null);
            setConfirming(false);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy('');
        }
    }
    function resetUpload() {
        setCsv(null);
        setZip(null);
        clearResults();
    }
// ==================================================
// PAGE UI
// ==================================================
    return (
        <>
            <Breadcrumb
                title="Bulk Course Upload"
                backPath={backPath}
            />
            <header className="lfm-page-header">
                <h1>Bulk Course Upload</h1>
                <p>
                    Import reusable course catalogue entries, course
                    overviews and PNG images using CSV and ZIP files.
                </p>
            </header>
            <div className="lfm-catalogue-page lfm-bulk-page">
                {/* Upload instructions */}
                <section className="lfm-assignment-panel">
                    <div className="lfm-academic-heading">
                        <div className="lfm-academic-icon">
                            <ClipboardList size={25} />
                        </div>
                        <div>
                            <h2>Upload Instructions</h2>
                            <p>
                                Prepare course information and
                                corresponding PNG images.
                            </p>
                        </div>
                    </div>
                    <ol className="lfm-bulk-instructions">
                        <li>
                            Download the category reference (writable academic years only) and
                            select the correct LearningPlex category IDs.
                        </li>
                        <li>
                            Prepare a CSV containing
                            {' '}<code>categoryid</code>,
                            {' '}<code>fullname</code> and
                            {' '}<code>overview</code>.
                        </li>
                        <li>
                            Enter a course overview for every record.
                            The maximum length is
                            {' '}{MAX_OVERVIEW_LENGTH.toLocaleString()}
                            {' '}characters.
                        </li>
                        <li>
                            Enclose overviews containing commas or
                            line breaks in double quotes when
                            preparing the CSV manually.
                        </li>
                        <li>
                            Name each PNG image exactly after
                            its course full name.
                        </li>
                        <li>
                            Place all PNG images directly inside
                            the ZIP without subfolders.
                        </li>
                        <li>
                            Review missing or unused images,
                            invalid overviews, duplicate courses
                            and other validation errors.
                        </li>
                    </ol>
                    {/* CSV format reference */}
                    <div className="lfm-csv-format-example">
                        <strong>Required CSV Format</strong>
                        <pre>{`categoryid,fullname,overview
113,Operating Systems,"Introduction to operating system concepts."
113,Data Structures,"Study of arrays, linked lists, trees and graphs."`}</pre>
                    </div>
                    <div className="lfm-bulk-download-actions">
                        <button
                            type="button"
                            className="btn btn-outline-secondary lfm-inline-button"
                            disabled={Boolean(busy)}
                            onClick={downloadTemplate}
                        >
                            <Download size={17} />
                            Download CSV Template
                        </button>
                        <button
                            type="button"
                            className="btn btn-outline-secondary lfm-inline-button"
                            disabled={Boolean(busy)}
                            onClick={downloadCategories}
                        >
                            <Download size={17} />
                            {busy === 'categories'
                                ? 'Preparing Categories...'
                                : 'Download LearningPlex Category Reference'}
                        </button>
                    </div>
                </section>
                {/* Operation feedback stays above the page, not in the page flow. */}
                {(confirming && preview || showCompletion && result || error) && (
                    <ActionDialog
                        title={confirming ? 'Confirm Bulk Import' : showCompletion ? 'Import Completed' : 'Unable to Complete Request'}
                        onClose={() => { setConfirming(false); setShowCompletion(false); setError(''); }}
                        onConfirm={confirming ? importCourses : undefined}
                        confirmLabel="Confirm Import"
                        busy={Boolean(busy)}
                        busyLabel="Importing Courses..."
                        error={error}
                    >
                        {confirming && preview ? <>
                            <p>Create <strong>{preview.summary.ready}</strong> course catalogue entries, including their overviews and PNG images? Duplicate and invalid records will be skipped. Existing courses will not be overwritten. No actual LearningPlex courses will be created.</p>
                            {preview.summary.invalidoverviews > 0 && <p className="text-danger">Records with invalid overviews will not be imported.</p>}
                            {preview.imagecheck?.missing > 0 && <p className="text-danger">Courses with missing images will not be imported.</p>}
                            {preview.imagecheck?.unused > 0 && <p>{preview.imagecheck.unused} unused image(s) will be ignored.</p>}
                            {preview.imagecheck?.invalid > 0 && <p className="text-danger">Invalid images will not be imported.</p>}
                        </> : showCompletion && result ? <p>{result.summary.imported} course catalogue entries created. {result.summary.skipped} skipped. {result.summary.failed} failed. The complete import report is available on this page.</p> : null}
                    </ActionDialog>
                )}
                {/* Upload files */}
                <section className="lfm-assignment-panel">
                    <div className="lfm-academic-heading">
                        <div className="lfm-academic-icon">
                            <Upload size={25} />
                        </div>
                        <div>
                            <h2>Upload Files</h2>
                            <p>
                                Select the course CSV and image ZIP.
                            </p>
                        </div>
                    </div>
                    <div className="lfm-bulk-upload-grid">
                        <FileUpload
                            id="lfm-bulk-csv"
                            title="Course CSV"
                            description="Category IDs, full names and course overviews"
                            extension=".csv"
                            limit="UTF-8 · Maximum 1 MB"
                            icon={FileSpreadsheet}
                            file={csv}
                            disabled={Boolean(busy)}
                            onChange={(file, message) =>
                                selectFile('csv', file, message)
                            }
                        />
                        <FileUpload
                            id="lfm-bulk-zip"
                            title="Course Images ZIP"
                            description="PNG images matching course full names"
                            extension=".zip"
                            limit="PNG images only · Maximum 50 MB"
                            icon={FileArchive}
                            file={zip}
                            disabled={Boolean(busy)}
                            onChange={(file, message) =>
                                selectFile('zip', file, message)
                            }
                        />
                    </div>
                    <div className="lfm-form-footer">
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            disabled={Boolean(busy)}
                            onClick={resetUpload}
                        >
                            Reset
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary lfm-inline-button"
                            disabled={
                                !csv
                                || !zip
                                || Boolean(busy)
                            }
                            onClick={validateFiles}
                        >
                            {busy === 'validation' ? (
                                <>
                                    <span
                                        className="spinner-border spinner-border-sm"
                                        aria-hidden="true"
                                    />
                                    Validating Files...
                                </>
                            ) : (
                                <>
                                    <FileCheck2 size={19} />
                                    Validate &amp; Preview
                                </>
                            )}
                        </button>
                    </div>
                </section>
                {/* Validation results */}
                {preview && (
                    <section className="lfm-assignment-panel">
                        <div className="lfm-assignment-toolbar">
                            <div>
                                <h2>Validation Results</h2>
                                <p>
                                    Review course information,
                                    overviews and image matching
                                    before confirming the import.
                                </p>
                            </div>
                            <div className="lfm-report-actions">
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary lfm-inline-button"
                                    disabled={Boolean(busy)}
                                    onClick={() => downloadReport(
                                        preview.rows,
                                        'learningplex-course-validation-report.csv'
                                    )}
                                >
                                    <Download size={16} />
                                    Download Report
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary lfm-inline-button"
                                    disabled={
                                        Boolean(busy)
                                        || !preview.imagecheck
                                    }
                                    onClick={() => downloadImageReport(
                                        preview.imagecheck
                                    )}
                                >
                                    <Download size={16} />
                                    Image Matching Report
                                </button>
                            </div>
                        </div>
                        <SummaryCards items={[
                            {
                                label: 'Total Records',
                                value: preview.summary.total
                            },
                            {
                                label: 'Ready to Import',
                                value: preview.summary.ready,
                                className: 'text-success'
                            },
                            {
                                label: 'Duplicates',
                                value: preview.summary.duplicate,
                                className: 'text-warning'
                            },
                            {
                                label: 'Invalid Records',
                                value: preview.summary.invalid,
                                className: 'text-danger'
                            }
                        ]} />
                        {/* NEW: Overview validation report */}
                        {preview.summary.invalidoverviews > 0 && (
                            <div className="alert alert-danger">
                                <div className="lfm-feedback-row">
                                    <AlertCircle size={22} />
                                    <div>
                                        <strong>
                                            Invalid Course Overviews
                                            {' ('}
                                            {preview.summary.invalidoverviews}
                                            {')'}
                                        </strong>
                                        <p className="mb-0 mt-1">
                                            Courses with missing or invalid
                                            overviews cannot be imported.
                                            Review the Course Overview column
                                            in the validation table.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                        {preview.summary.invalidoverviews === 0 && (
                            <div className="alert alert-success">
                                <div className="lfm-feedback-row">
                                    <CheckCircle2 size={21} />
                                    All course overviews passed
                                    overview validation.
                                </div>
                            </div>
                        )}
                        <ImageMatchingReport
                            data={preview.imagecheck}
                        />
                        <ResultsTable
                            key="validation"
                            rows={preview.rows}
                            mode="validation"
                        />
                        {!preview.summary.ready && (
                            <div className="alert alert-warning mt-3 mb-0">
                                No valid courses are available for import.
                                Correct the errors and validate again.
                            </div>
                        )}
                        <div className="lfm-assignment-footer">
                            <span className="text-muted small">
                                Only {preview.summary.ready}
                                {' '}valid record(s) will be imported.
                            </span>
                            <button
                                type="button"
                                className="btn btn-primary lfm-inline-button"
                                disabled={
                                    Boolean(busy)
                                    || !preview.summary.ready
                                }
                                onClick={() => {
                                    setError('');
                                    setConfirming(true);
                                }}
                            >
                                <BookOpen size={18} />
                                Import Courses ({preview.summary.ready})
                            </button>
                        </div>
                    </section>
                )}
                {/* Final import results */}
                {result && (
                    <section className="lfm-assignment-panel">
                        <div className="lfm-assignment-toolbar">
                            <div>
                                <h2>Import Results</h2>
                                <p>
                                    Review the outcome of the bulk import.
                                </p>
                            </div>
                            <div className="lfm-report-actions">
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary lfm-inline-button"
                                    disabled={Boolean(busy)}
                                    onClick={() => downloadReport(
                                        result.rows,
                                        'learningplex-course-import-results.csv'
                                    )}
                                >
                                    <Download size={17} />
                                    Download Results
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary lfm-inline-button"
                                    disabled={
                                        Boolean(busy)
                                        || !result.imagecheck
                                    }
                                    onClick={() => downloadImageReport(
                                        result.imagecheck
                                    )}
                                >
                                    <Download size={17} />
                                    Image Matching Report
                                </button>
                            </div>
                        </div>
                        <div className={
                            `alert ${
                                result.summary.imported > 0
                                && result.summary.skipped === 0
                                && result.summary.failed === 0
                                    ? 'alert-success'
                                    : 'alert-warning'
                            }`
                        } role="status">
                            <div className="lfm-feedback-row">
                                {result.summary.imported > 0
                                    && result.summary.skipped === 0
                                    && result.summary.failed === 0
                                    ? <CheckCircle2 size={23} />
                                    : <AlertCircle size={23} />}
                                <div>
                                    <strong>
                                        Import processing completed.
                                    </strong>
                                    <p className="mb-0 mt-1">
                                        {result.summary.imported}
                                        {' '}course catalogue entries created.
                                        {' '}{result.summary.skipped}
                                        {' '}skipped.
                                        {' '}{result.summary.failed}
                                        {' '}failed.
                                    </p>
                                </div>
                            </div>
                        </div>
                        <SummaryCards items={[
                            {
                                label: 'Total Records',
                                value: result.summary.total
                            },
                            {
                                label: 'Imported',
                                value: result.summary.imported,
                                className: 'text-success'
                            },
                            {
                                label: 'Skipped',
                                value: result.summary.skipped,
                                className: 'text-muted'
                            },
                            {
                                label: 'Failed',
                                value: result.summary.failed,
                                className: 'text-danger'
                            }
                        ]} />
                        {result.imagecheck ? (
                            <ImageMatchingReport
                                data={result.imagecheck}
                            />
                        ) : (
                            <Warnings warnings={result.warnings} />
                        )}
                        <ResultsTable
                            key="import"
                            rows={result.rows}
                            mode="import"
                        />
                        <div className="lfm-form-footer">
                            <button
                                type="button"
                                className="btn btn-outline-secondary"
                                disabled={Boolean(busy)}
                                onClick={resetUpload}
                            >
                                Import More Courses
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary lfm-inline-button"
                                disabled={Boolean(busy)}
                                onClick={() => navigate(backPath)}
                            >
                                <BookOpen size={18} />
                                View Course Catalogue
                            </button>
                        </div>
                    </section>
                )}
            </div>
        </>
    );
}
