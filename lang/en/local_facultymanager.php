<?php

defined('MOODLE_INTERNAL') || die();


// ==================================================
// PLUGIN INFORMATION
// ==================================================

$string['pluginname'] =
    'Faculty & Course Assignment';

$string['facultymanager:manage'] =
    'Manage faculty, course catalogue entries and instructor assignments';

$string['settingsheading'] =
    'Faculty & Course Assignment settings';

$string['choose'] =
    '-- Select existing LearningPlex record --';


// ==================================================
// FACULTY AND INSTRUCTOR ROLES
// ==================================================

$string['systemroles'] =
    'Faculty and instructor system roles';

$string['systemroles_desc'] =
    'Select the existing system-context roles used to identify faculty and instructors.';

$string['courseroles'] =
    'Instructor course roles';

$string['courseroles_desc'] =
    'Select the existing roles used to enrol instructors into generated courses.';

$string['visitingsystemrole'] =
    'Visiting Faculty system role';

$string['labsystemrole'] =
    'Laboratory Instructors / Assistants / Technicians system role';

$string['teachingsystemrole'] =
    'Teaching Staff system role';

$string['visitingcourserole'] =
    'Visiting Faculty course role';

$string['labcourserole'] =
    'Laboratory Instructors / Assistants / Technicians course role';

$string['teachingcourserole'] =
    'Teaching Staff course role';

$string['role_desc'] =
    'Select the actual university-approved LearningPlex role.';


// ==================================================
// ACADEMIC CATEGORY CONFIGURATION
// ==================================================

$string['academicheading'] =
    'Academic category configuration';

$string['yearprefix'] =
    'Academic year category prefix';

$string['yearprefix_desc'] =
    'Prefix identifying academic years at the root of the category hierarchy.';

$string['oddsemester'] =
    'Odd semester category name';

$string['evensemester'] =
    'Even semester category name';

$string['semester_desc'] =
    'Exact category name immediately below the academic year.';


// ==================================================
// CURRENT ACADEMIC YEAR
// ==================================================

$string['currentyear'] =
    'Current Academic Year';

$string['currentyear_desc'] =
    'Select the current academic year and save changes. '
    . 'A new selection permanently locks earlier years and '
    . 'queues the preceding year’s active course catalogue entries '
    . 'for automatic copying. Only the next consecutive year can '
    . 'be selected after initialization; finish or retry the '
    . 'current rollover before advancing. Review copy outcomes '
    . 'under Courses → Academic Year Rollover. Saving an unchanged '
    . 'year does not run another rollover.';

$string['yearcurrent'] =
    'Current';

$string['yearconfigurationinvalid'] =
    'Configuration needs attention';

$string['yearselectionunavailable'] =
    'Saved academic year unavailable (ID {$a}); check academic category settings.';

$string['yearselectioninvalid'] =
    'Select a valid LearningPlex academic year.';

$string['yearsettingsnotready'] =
    'Complete the Faculty & Course Assignment installation or upgrade first.';

$string['yearnotconfigured'] =
    '-- Select current academic year --';

$string['yearnoeligible'] =
    'No eligible year — check academic category names and semester structure';


// ==================================================
// CURRENT SEMESTER
// ==================================================

$string['currentsemester'] =
    'Current Semester';

$string['currentsemester_desc'] =
    'Select the current semester belonging to the active academic year. '
    . 'This semester will be selected by default throughout '
    . 'Faculty & Course Assignment. Save the academic year first '
    . 'when activating a new academic year.';

$string['semesternotconfigured'] =
    '-- Select current semester --';

$string['semesterselectioninvalid'] =
    'Select a valid semester belonging to the current academic year.';


// ==================================================
// GENERAL APPLICATION MESSAGES
// ==================================================

$string['buildmissing'] =
    'Faculty & Course Assignment frontend build is missing or invalid.';

$string['pageunavailable'] =
    'This Faculty & Course Assignment page is unavailable or you do not have access.';

$string['invalidrequest'] =
    '{$a}';

$string['requestfailed'] =
    'The request could not be completed. Contact the LMS administrator.';


// ==================================================
// FIXED INSTITUTIONAL ROLES
// ==================================================

$string['fixedroles'] =
    'Fixed faculty and instructor roles';

$string['fixedroles_desc'] =
    'LearningPlex uses visiting, lab and faculty in both System '
    . 'and Course contexts. These are existing university roles, '
    . 'not editable mappings. Both context types must be enabled '
    . 'in each role definition.';

$string['fixedrole_status'] =
    '{$a->role}: System — {$a->system}; Course — {$a->course}';

$string['fixedrole_ready'] =
    'Ready';

$string['fixedrole_missing'] =
    'Missing or context not enabled';


// ==================================================
// SCHEDULED TASKS
// ==================================================

$string['rollovertask'] =
    'Copy course catalogue entries for academic-year rollover';

$string['reconcileenrolmentstask'] =
    'Synchronize existing instructor enrolments';


// ==================================================
// PRIVACY: COURSE CATALOGUE
// ==================================================

$string['privacy:metadata:local_fm_catalogue'] =
    'Course catalogue records and their creation information.';

$string['privacy:metadata:createdby'] =
    'The administrator who created the course catalogue entry.';

$string['privacy:metadata:catalogueid'] =
    'The related course catalogue entry.';

$string['privacy:metadata:categoryid'] =
    'The LearningPlex course category ID.';

$string['privacy:metadata:fullname'] =
    'The course full name.';

$string['privacy:metadata:overview'] =
    'The course overview text.';

$string['privacy:metadata:timecreated'] =
    'The time the record was created.';

$string['privacy:metadata:timemodified'] =
    'The time the record was updated.';

$string['privacy:metadata:everassigned'] =
    'Whether this course catalogue entry has ever been assigned.';


// ==================================================
// PRIVACY: INSTRUCTOR ASSIGNMENTS
// ==================================================

$string['privacy:metadata:local_fm_assignment'] =
    'Instructor assignments, imported relationships and generated course metadata.';

$string['privacy:metadata:userid'] =
    'The instructor assigned to the course.';

$string['privacy:metadata:assignedby'] =
    'The administrator who assigned the course. Zero indicates automatic registration.';

$string['privacy:metadata:instructorname'] =
    'The instructor name captured during assignment.';

$string['privacy:metadata:courseid'] =
    'The associated actual LearningPlex course ID.';

$string['privacy:metadata:roleid'] =
    'The configured instructor role associated with the relationship.';

$string['privacy:metadata:stafftype'] =
    'The faculty or instructor classification.';

$string['privacy:metadata:shortname'] =
    'The actual course short name.';

$string['privacy:metadata:active'] =
    'Whether the assignment is active.';

$string['privacy:metadata:enrolid'] =
    'The tracked enrolment method instance.';

$string['privacy:metadata:userenrolid'] =
    'The tracked instructor enrolment record.';

$string['privacy:metadata:origin'] =
    'Whether the relationship was generated or registered from '
    . 'an existing LearningPlex course enrolment.';


// ==================================================
// PRIVACY: CORE LMS INTEGRATION
// ==================================================

$string['privacy:metadata:core_files'] =
    'Course images are stored using the LearningPlex File API.';

$string['privacy:metadata:core_course'] =
    'Generated courses contain instructor-specific summaries.';

$string['privacy:metadata:core_enrol'] =
    'The assigned instructor is enrolled into the generated course.';


// ==================================================
// PRIVACY: ASSIGNMENT LIFECYCLE
// ==================================================

$string['privacy:metadata:local_fm_history'] =
    'Assignment lifecycle events and registration history.';

$string['privacy:metadata:assignmentid'] =
    'The related assignment.';

$string['privacy:metadata:actorid'] =
    'The administrator performing the action. Zero indicates an automatic action.';

$string['privacy:metadata:action'] =
    'The assignment lifecycle action.';


// ==================================================
// PRIVACY: ACADEMIC YEAR ROLLOVER
// ==================================================

$string['privacy:metadata:local_fm_rollover'] =
    'Academic-year activation and copy history; no administrator identity is recorded.';

$string['privacy:metadata:local_fm_rollitem'] =
    'Course-copy outcomes for each rollover.';

$string['privacy:metadata:sourceyear'] =
    'Source academic-year category ID.';

$string['privacy:metadata:targetyear'] =
    'Destination academic-year category ID.';

$string['privacy:metadata:sourcename'] =
    'Source academic-year name.';

$string['privacy:metadata:targetname'] =
    'Destination academic-year name.';

$string['privacy:metadata:startyear'] =
    'Calendar year in which the academic year starts.';

$string['privacy:metadata:closedyears'] =
    'Previously closed academic-year category IDs.';

$string['privacy:metadata:status'] =
    'Copy or rollover status.';

$string['privacy:metadata:runid'] =
    'Rollover history record ID.';

$string['privacy:metadata:sourceid'] =
    'Source course catalogue entry ID.';

$string['privacy:metadata:sourcepath'] =
    'Source category path.';

$string['privacy:metadata:targetpath'] =
    'Destination category path.';

$string['privacy:metadata:targetid'] =
    'Destination course catalogue entry ID.';

$string['privacy:metadata:message'] =
    'Copy outcome or validation message.';