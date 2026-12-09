import React, { useId } from 'react';

import {
    Search,
    RotateCcw,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
    ChevronLeft,
    ChevronRight
} from 'lucide-react';

import './TableControls.css';


export function TableControls({
    search = '',
    onSearch,
    placeholder = 'Search records...',
    filters = [],
    pageSize = 20,
    onPageSize,
    onReset,
    disabled = false,
    filtersDisabled = false
}) {

    const id = useId();

    return (
        <div className="lfm-table-controls">

            <div className="lfm-control-field lfm-control-search">
                <label htmlFor={`${id}-search`}>
                    Search
                </label>

                <div className="input-group lfm-search">
                    <span className="input-group-text">
                        <Search size={18} />
                    </span>

                    <input
                        id={`${id}-search`}
                        type="search"
                        className="form-control"
                        value={search}
                        placeholder={placeholder}
                        maxLength={200}
                        disabled={disabled}
                        onChange={event =>
                            onSearch(event.target.value)
                        }
                    />
                </div>
            </div>

            {filters.map(filter => (
                <div
                    className="lfm-control-field"
                    key={filter.key}
                >
                    <label htmlFor={`${id}-${filter.key}`}>
                        {filter.label}
                    </label>

                    <select
                        id={`${id}-${filter.key}`}
                        className="form-select"
                        value={filter.value}
                        disabled={disabled || filtersDisabled}
                        onChange={event =>
                            filter.onChange(event.target.value)
                        }
                    >
                        {filter.options.map(option => (
                            <option
                                key={option.value}
                                value={option.value}
                            >
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>
            ))}

            {onPageSize && (
                <div className="lfm-control-field">
                    <label htmlFor={`${id}-pagesize`}>
                        Records per page
                    </label>

                    <select
                        id={`${id}-pagesize`}
                        className="form-select"
                        value={pageSize}
                        disabled={disabled}
                        onChange={event =>
                            onPageSize(Number(event.target.value))
                        }
                    >
                        {[10, 20, 50, 100].map(size => (
                            <option key={size} value={size}>
                                {size}
                            </option>
                        ))}
                    </select>
                </div>
            )}

            {onReset && (
                <div className="lfm-control-reset">
                    <button
                        type="button"
                        className="
                            btn
                            btn-outline-secondary
                            lfm-inline-button
                        "
                        disabled={disabled}
                        onClick={onReset}
                    >
                        <RotateCcw size={16} />
                        Reset Filters
                    </button>
                </div>
            )}

        </div>
    );
}


export function SortableHeader({
    label,
    field,
    sortKey,
    direction,
    onSort
}) {

    const active = field === sortKey;

    const Icon = !active
        ? ArrowUpDown
        : direction === 'asc'
            ? ArrowUp
            : ArrowDown;

    const nextDirection =
        active && direction === 'asc'
            ? 'desc'
            : 'asc';

    return (
        <th
            scope="col"
            aria-sort={
                active
                    ? direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                    : 'none'
            }
        >
            <button
                type="button"
                className={
                    `lfm-sort-heading ${
                        active ? 'lfm-sort-active' : ''
                    }`
                }
                onClick={() => onSort(field, nextDirection)}
                aria-label={
                    `Sort by ${label}, ${
                        nextDirection === 'asc'
                            ? 'ascending'
                            : 'descending'
                    }`
                }
            >
                <span>{label}</span>
                <Icon size={14} aria-hidden="true" />
            </button>
        </th>
    );
}


export function Pagination({
    page,
    pageSize,
    total,
    onPage,
    noun = 'records',
    disabled = false
}) {

    const totalPages = Math.max(
        1,
        Math.ceil(total / pageSize)
    );

    const first = total
        ? page * pageSize + 1
        : 0;

    const last = Math.min(
        (page + 1) * pageSize,
        total
    );

    return (
        <div className="
            card-footer
            bg-transparent
            lfm-pagination
        ">
            <span
                className="text-muted small"
                aria-live="polite"
            >
                Showing {first}–{last} of {total} {noun}
            </span>

            <div className="lfm-pagination-controls">

                <button
                    type="button"
                    className="
                        btn
                        btn-outline-secondary
                        btn-sm
                        lfm-inline-button
                    "
                    disabled={disabled || page === 0}
                    onClick={() => onPage(page - 1)}
                >
                    <ChevronLeft size={16} />
                    Previous
                </button>

                <span className="small">
                    {page + 1} / {totalPages}
                </span>

                <button
                    type="button"
                    className="
                        btn
                        btn-outline-secondary
                        btn-sm
                        lfm-inline-button
                    "
                    disabled={
                        disabled || page + 1 >= totalPages
                    }
                    onClick={() => onPage(page + 1)}
                >
                    Next
                    <ChevronRight size={16} />
                </button>

            </div>
        </div>
    );
}
