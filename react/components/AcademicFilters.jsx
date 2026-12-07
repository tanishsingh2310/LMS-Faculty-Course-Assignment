import React, { useId } from 'react';

import { CalendarDays } from 'lucide-react';

export default function AcademicFilters({

    years,
    yearId,
    semesterId,
    onYearChange,
    onSemesterChange,
    disabled = false,
    disableYear = false

}) {

    const yearFieldId = useId();
    const semesterFieldId = useId();

    const selectedYear = years.find(
        year => String(year.id) === String(yearId)
    );

    const semesters = selectedYear?.semesters || [];

    return (

        <section className="lfm-academic-panel">

            <div className="lfm-academic-heading">

                <div className="lfm-academic-icon">
                    <CalendarDays size={26} />
                </div>

                <div>

                    <h2>Academic Selection</h2>

                    <p>
                        Select an academic year and semester
                        to display the available courses.
                    </p>

                </div>

            </div>

            <div className="lfm-academic-controls">

                <div className="lfm-academic-field">

                    <label htmlFor={yearFieldId}>
                        Academic Year
                    </label>

                    <select
                        id={yearFieldId}
                        className="form-select"
                        value={yearId}
                        disabled={disabled || disableYear}
                        onChange={event =>
                            onYearChange(event.target.value)
                        }
                    >

                        <option value="">
                            Select Academic Year
                        </option>

                        {years.map(year => (

                            <option
                                key={year.id}
                                value={year.id}
                            >

                                {year.name}

                                {year.status
                                    ? ` — ${{
                                        current: 'Current',
                                        locked: 'Locked',
                                        upcoming: 'Upcoming',
                                        unavailable: 'Unavailable'
                                    }[year.status] || year.status}`
                                    : ''
                                }

                            </option>

                        ))}

                    </select>

                </div>

                <div className="lfm-academic-field">

                    <label htmlFor={semesterFieldId}>
                        Semester
                    </label>

                    <select
                        id={semesterFieldId}
                        className="form-select"
                        value={semesterId}
                        disabled={
                            disabled ||
                            !yearId ||
                            semesters.length === 0
                        }
                        onChange={event =>
                            onSemesterChange(event.target.value)
                        }
                    >

                        <option value="">
                            Select Semester
                        </option>

                        {semesters.map(semester => (

                            <option
                                key={semester.id}
                                value={semester.id}
                            >

                                {semester.name}
                                {semester.iscurrent ? ' — Current' : ''}

                            </option>

                        ))}

                    </select>

                </div>

            </div>

            {selectedYear?.status &&
                selectedYear.status !== 'current' && (

                    <div
                        className="alert alert-info mt-3 mb-0"
                        role="status"
                    >

                        {selectedYear.status === 'locked'

                            ? 'Previous academic year — catalogue and instructor assignments are read-only.'

                            : selectedYear.status === 'upcoming'

                                ? 'Upcoming academic year — catalogue preparation is allowed; instructor assignments are locked.'

                                : 'Academic year is unavailable for changes. Contact a LearningPlex administrator.'

                        }

                    </div>

                )}

            {selectedYear && semesters.length === 0 && (

                <p className="text-muted small mt-3 mb-0">

                    No semesters are available for this academic year.

                </p>

            )}

        </section>

    );

}