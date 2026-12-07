import React, {

    useState,

    useEffect,

    useRef

} from 'react';


import {

    Folder,

    FolderOpen,

    ChevronRight,

    ChevronDown,

    BookOpen,

    CheckCircle2

} from 'lucide-react';


// Return every course contained in a category,
// including courses in its subcategories.

export function collectCourses(node) {

    return [

        ...(node.courses || []),

        ...(node.children || []).flatMap(collectCourses)

    ];

}


// ==================================================
// CATEGORY COMPONENT
// ==================================================

function CategoryNode({

    node,

    selected,

    assigned,

    onToggleCourse,

    onToggleGroup,

    disabled,

    depth = 0

}) {

    const [expanded, setExpanded] = useState(true);

    const checkboxRef = useRef(null);


    const allCourses = collectCourses(node);


    // Exclude courses already assigned to this staff member.

    const availableIds = allCourses

        .map(course => Number(course.id))

        .filter(id => !assigned.has(id));


    const selectedCount = availableIds.filter(

        id => selected.has(id)

    ).length;


    const allSelected =

        availableIds.length > 0 &&

        selectedCount === availableIds.length;


    const partiallySelected =

        selectedCount > 0 && !allSelected;


    useEffect(() => {

        if (checkboxRef.current) {

            checkboxRef.current.indeterminate =

                partiallySelected;

        }

    }, [partiallySelected]);


    return (

        <div className={

            `lfm-tree-category ${depth === 0 ? 'lfm-tree-root' : ''}`

        }>


            {/* Category heading */}

            <div className="lfm-tree-category-header">


                <button

                    type="button"

                    className="lfm-tree-toggle"

                    aria-expanded={expanded}

                    onClick={() => setExpanded(value => !value)}

                >

                    {expanded ? (

                        <ChevronDown size={17} />

                    ) : (

                        <ChevronRight size={17} />

                    )}


                    {expanded ? (

                        <FolderOpen

                            size={21}

                            className="lfm-tree-folder"

                        />

                    ) : (

                        <Folder

                            size={21}

                            className="lfm-tree-folder"

                        />

                    )}


                    <span>{node.name}</span>


                    <span className="lfm-tree-count">

                        {allCourses.length}

                    </span>

                </button>


                {/* Select all courses within this category */}

                <label className="lfm-tree-select-all">

                    <input

                        ref={checkboxRef}

                        type="checkbox"

                        className="form-check-input"

                        aria-label={`Select all available courses in ${node.name}`}

                        aria-checked={

                            partiallySelected ? 'mixed' : allSelected

                        }

                        checked={allSelected}

                        disabled={

                            disabled ||

                            availableIds.length === 0

                        }

                        onChange={() => onToggleGroup(

                            availableIds,

                            !allSelected

                        )}

                    />

                    <span>Select all</span>

                </label>

            </div>


            {/* Expandable category content */}

            {expanded && (

                <div className="lfm-tree-content">


                    {/* Courses directly inside this category */}

                    {(node.courses || []).map(course => {

                        const id = Number(course.id);

                        const isAssigned = assigned.has(id);


                        return (

                            <label

                                key={id}

                                className={

                                    `lfm-tree-course ${isAssigned ? 'lfm-tree-course-assigned' : ''}`

                                }

                            >

                                <input

                                    type="checkbox"

                                    className="form-check-input"

                                    checked={

                                        isAssigned ||

                                        selected.has(id)

                                    }

                                    disabled={disabled || isAssigned}

                                    onChange={() => onToggleCourse(id)}

                                />


                                <BookOpen

                                    size={18}

                                    className="lfm-tree-course-icon"

                                />


                                <span className="lfm-tree-course-name">

                                    {course.fullname}

                                </span>


                                {isAssigned && (

                                    <span className="lfm-assigned-label">

                                        <CheckCircle2 size={15} />

                                        Already assigned

                                    </span>

                                )}

                            </label>

                        );

                    })}


                    {/* Recursive subcategories */}

                    {(node.children || []).map(child => (

                        <CategoryNode

                            key={child.id}

                            node={child}

                            selected={selected}

                            assigned={assigned}

                            onToggleCourse={onToggleCourse}

                            onToggleGroup={onToggleGroup}

                            disabled={disabled}

                            depth={depth + 1}

                        />

                    ))}


                    {allCourses.length === 0 && (

                        <p className="lfm-tree-empty">

                            No courses available.

                        </p>

                    )}

                </div>

            )}

        </div>

    );

}


// ==================================================
// MAIN CATEGORY TREE
// ==================================================

export default function CategoryTree({

    nodes,

    selected,

    assigned,

    onToggleCourse,

    onToggleGroup,

    disabled = false

}) {

    if (!nodes.length) {

        return (

            <div className="lfm-tree-empty-state">

                <FolderOpen size={40} />

                <h3 className="h6">

                    No courses available

                </h3>

                <p className="text-muted mb-0">

                    No course catalogue entries have been created

                    for this semester.

                </p>

            </div>

        );

    }


    return (

        <div className="lfm-category-tree">

            {nodes.map(node => (

                <CategoryNode

                    key={node.id}

                    node={node}

                    selected={selected}

                    assigned={assigned}

                    onToggleCourse={onToggleCourse}

                    onToggleGroup={onToggleGroup}

                    disabled={disabled}

                />

            ))}

        </div>

    );

}
