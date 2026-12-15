import React, { useState } from 'react';

import {
    Folder,
    FolderOpen,
    ChevronRight,
    ChevronDown,
    BookOpen,
    UsersRound,
    Pencil,
    Archive,
    ArchiveRestore,
    Trash2
} from 'lucide-react';


// ==================================================
// COUNT COURSES RECURSIVELY
// ==================================================

export function countCatalogueCourses(nodes) {

    return nodes.reduce((total, node) =>

        total

        + (node.courses || []).length

        + countCatalogueCourses(node.children || []),

        0
    );
}


// ==================================================
// COURSE ROW
// ==================================================

function CourseRow({

    course,
    onEdit,
    onViewInstructors,
    onChangeStatus,
    onDelete,
    disabled

}) {

    return (

        <div className="lfm-catalogue-course">

            {/* Course image */}

            <div className="lfm-course-thumbnail">

                {course.imageurl ? (

                    <img
                        src={course.imageurl}
                        alt=""
                        loading="lazy"
                    />

                ) : (

                    <BookOpen size={27} />

                )}

            </div>


            {/* Course information */}

            <div className="lfm-catalogue-course-info">

                <h3>{course.fullname}</h3>

                <div className="lfm-course-meta">

                    <span>

                        <UsersRound size={14} />

                        {course.assignmentcount || 0}
                        {' '}instructor(s) assigned

                    </span>

                    {!course.active && (

                        <span className="lfm-archived-label">

                            <Archive size={13} />

                            Archived

                        </span>

                    )}

                </div>

            </div>


            {/* Course actions */}

            <div className="lfm-catalogue-actions">

                <button

                    type="button"

                    className="
                        btn
                        btn-outline-secondary
                        btn-sm
                        lfm-inline-button
                    "

                    disabled={disabled}

                    onClick={() => onViewInstructors(course)}

                >

                    <UsersRound size={15} />

                    View Instructors

                </button>


                <button

                    type="button"

                    className="
                        btn
                        btn-outline-secondary
                        btn-sm
                        lfm-inline-button
                    "

                    disabled={disabled || course.cataloguewritable !== true}

                    onClick={() => onEdit(course)}

                    aria-label={`Edit ${course.fullname}`}

                >

                    <Pencil size={15} />

                    Edit

                </button>


                <button

                    type="button"

                    className="
                        btn
                        btn-outline-secondary
                        btn-sm
                        lfm-inline-button
                    "

                    disabled={disabled || course.cataloguewritable !== true}

                    onClick={() => onChangeStatus(course)}

                >

                    {course.active ? (

                        <>

                            <Archive size={15} />

                            Archive

                        </>

                    ) : (

                        <>

                            <ArchiveRestore size={15} />

                            Restore

                        </>

                    )}

                </button>

                <button type="button" className="btn btn-outline-danger btn-sm lfm-inline-button"
                    disabled={disabled || course.cataloguewritable !== true || course.candelete !== true || !onDelete}
                    title={course.candelete ? 'Delete course catalogue entry' : 'Unassign all instructors or check academic-year restrictions.'}
                    onClick={() => onDelete(course)}>
                    <Trash2 size={15} /> Delete
                </button>
            </div>

        </div>

    );
}


// ==================================================
// RECURSIVE CATEGORY NODE
// ==================================================

function CatalogueNode({

    node,
    onEdit,
    onViewInstructors,
    onChangeStatus,
    onDelete,
    disabled,
    depth = 0

}) {

    const [expanded, setExpanded] = useState(false);

    const count = countCatalogueCourses([node]);

    return (

        <div className={

            `lfm-tree-category ${
                depth === 0 ? 'lfm-tree-root' : ''
            }`

        }>

            <div className="lfm-tree-category-header">

                <button

                    type="button"

                    className="lfm-tree-toggle"

                    aria-expanded={expanded}

                    onClick={() => setExpanded(value => !value)}

                >

                    {expanded

                        ? <ChevronDown size={17} />

                        : <ChevronRight size={17} />

                    }

                    {expanded

                        ? <FolderOpen
                            size={21}
                            className="lfm-tree-folder"
                        />

                        : <Folder
                            size={21}
                            className="lfm-tree-folder"
                        />

                    }

                    <span>{node.name}</span>

                    <span className="lfm-tree-count">

                        {count}

                    </span>

                </button>

            </div>


            {expanded && (

                <div className="lfm-tree-content">

                    {(node.courses || []).map(course => (

                        <CourseRow

                            key={course.id}

                            course={course}

                            onEdit={onEdit}

                            onViewInstructors={onViewInstructors}

                            onChangeStatus={onChangeStatus}
                            onDelete={onDelete}

                            disabled={disabled}

                        />

                    ))}


                    {(node.children || []).map(child => (

                        <CatalogueNode

                            key={child.id}

                            node={child}

                            onEdit={onEdit}

                            onViewInstructors={onViewInstructors}

                            onChangeStatus={onChangeStatus}
                            onDelete={onDelete}

                            disabled={disabled}

                            depth={depth + 1}

                        />

                    ))}

                </div>

            )}

        </div>

    );
}


// ==================================================
// MAIN CATALOGUE TREE
// ==================================================

export default function CatalogueTree({

    nodes,
    onEdit,
    onViewInstructors,
    onChangeStatus,
    onDelete,
    disabled = false

}) {

    if (!nodes.length) {

        return (

            <div className="lfm-tree-empty-state">

                <BookOpen size={42} />

                <h3 className="h5">

                    No course catalogue entries found

                </h3>

                <p className="text-muted mb-0">

                    Create a course or change your search filters.

                </p>

            </div>

        );
    }


    return (

        <div className="lfm-category-tree">

            {nodes.map(node => (

                <CatalogueNode

                    key={node.id}

                    node={node}

                    onEdit={onEdit}

                    onViewInstructors={onViewInstructors}

                    onChangeStatus={onChangeStatus}
                            onDelete={onDelete}

                    disabled={disabled}

                />

            ))}

        </div>

    );
}
