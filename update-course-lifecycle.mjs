import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const files = new Map();
const raw = String.raw;

const read = f =>
    files.get(f)
    ?? fs.readFileSync(path.join(root, f), 'utf8')
        .replace(/\r\n/g, '\n');

const set = (f, s) =>
    files.set(f, s.endsWith('\n') ? s : s + '\n');


function replace(f, before, after) {

    const s = read(f);

    if (
        !s.includes(before)
        || s.indexOf(before) !== s.lastIndexOf(before)
    ) {
        throw new Error(
            'Unexpected source in '
            + f + ': ' + before.slice(0, 80)
        );
    }

    set(f, s.replace(before, () => after));
}


function between(f, start, end, content) {

    const s = read(f);
    const a = s.indexOf(start);
    const b = s.indexOf(end, a + start.length);

    if (a < 0 || b < 0) {
        throw new Error(
            'Unexpected source in ' + f + ': ' + start
        );
    }

    set(f, s.slice(0, a) + content + s.slice(b));
}


// Verify compatible source version.

if (
    !/\$plugin->version\s*=\s*202612040[89];/
        .test(read('version.php'))
) {
    throw new Error(
        'Expected version 2026120408 or 2026120409. '
        + 'No files changed.'
    );
}


// ==================================================
// COMPLETE LIFECYCLE SERVICE
// ==================================================

set('classes/local/lifecycle.php', raw`<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class lifecycle {

    public const HISTORY = 'local_fm_history';

    public static function record(
        int $id,
        string $action
    ): void {

        global $DB, $USER;

        $DB->insert_record(self::HISTORY, (object)[
            'assignmentid' => $id,
            'action' => $action,
            'actorid' => (int)$USER->id,
            'timecreated' => time(),
        ]);
    }


    public static function history(int $id): array {

        global $DB;

        $rows = $DB->get_records_sql(
            "SELECT h.*, u.firstname, u.lastname,
                    u.deleted, u.id AS actor
               FROM {local_fm_history} h
          LEFT JOIN {user} u ON u.id = h.actorid
              WHERE h.assignmentid = :id
           ORDER BY h.timecreated ASC, h.id ASC",
            ['id' => $id]
        );

        return array_values(array_map(static fn($r) => [
            'action' => $r->action,
            'actor' => $r->actor && !$r->deleted
                ? staff::name($r)
                : 'Unavailable administrator',
            'timecreated' => (int)$r->timecreated,
        ], $rows));
    }


    // Remove plugin relationships only when the
    // associated actual course no longer exists.
    //
    // Do not acquire the catalogue lock here.
    // Native course deletion may dispatch this event
    // while the calling operation already owns it.

    public static function forget_course(
        int $courseid
    ): void {

        global $DB;

        if (
            $courseid <= 0
            || $DB->record_exists(
                'course',
                ['id' => $courseid]
            )
        ) {
            return;
        }

        $transaction = $DB->start_delegated_transaction();

        try {

            foreach (
                $DB->get_records(
                    catalogue::ASSIGNMENTS,
                    ['courseid' => $courseid],
                    '',
                    'id'
                ) as $row
            ) {
                $DB->delete_records(
                    self::HISTORY,
                    ['assignmentid' => $row->id]
                );
            }

            $DB->delete_records(
                catalogue::ASSIGNMENTS,
                ['courseid' => $courseid]
            );

            $transaction->allow_commit();

        } catch (\Throwable $e) {

            $transaction->rollback($e);
        }
    }


    // Repair stale relationships left behind by
    // course deletions made before this update.

    public static function prune_missing(
        ?int $catalogueid = null
    ): void {

        global $DB;

        $sql = "
            SELECT DISTINCT a.courseid
              FROM {local_fm_assignment} a
         LEFT JOIN {course} c ON c.id = a.courseid
             WHERE c.id IS NULL
        ";

        $params = [];

        if ($catalogueid !== null) {

            $sql .= ' AND a.catalogueid = :catalogueid';

            $params['catalogueid'] = $catalogueid;
        }

        foreach (
            $DB->get_fieldset_sql($sql, $params) as $id
        ) {
            self::forget_course((int)$id);
        }
    }


    // Native course-deleted event observer.
    //
    // Retains the Course Catalogue record and image.

    public static function course_deleted(
        \core\event\course_deleted $event
    ): void {

        global $DB;

        if (
            $DB->get_manager()->table_exists(
                new \xmldb_table(catalogue::ASSIGNMENTS)
            )
        ) {
            self::forget_course((int)$event->objectid);
        }
    }


    // Initialize newly generated actual courses.

    public static function prepare_course(
        \stdClass $course
    ): void {

        global $DB;

        $id = (int)$course->id;

        $context = \context_course::instance($id);

        require_capability(
            'moodle/course:update',
            $context
        );

        require_capability(
            'moodle/course:manageactivities',
            $context
        );

        $actions =
            \core_courseformat\formatactions::section($id);


        // General section plus five units.

        $actions->create_if_missing(range(0, 5));


        // Remove extra empty sections, if the installed
        // format created more sections than requested.

        foreach (
            $DB->get_records_select(
                'course_sections',
                'course = :id AND section > 5',
                ['id' => $id],
                'section DESC'
            ) as $extra
        ) {

            if (
                !empty($extra->sequence)
                || !empty($extra->summary)
                || !empty($extra->component)
            ) {
                access::fail(
                    'The course format created unexpected content. '
                    . 'Course creation stopped.'
                );
            }

            $section = get_fast_modinfo($id)
                ->get_section_info(
                    (int)$extra->section,
                    MUST_EXIST
                );

            if (!$actions->delete($section, false, false)) {
                access::fail(
                    'Unable to remove an extra default section.'
                );
            }
        }


        // Rename all six sections.

        for ($n = 0; $n <= 5; $n++) {

            $section = get_fast_modinfo($id)
                ->get_section_info($n, MUST_EXIST);

            $actions->update($section, [
                'name' => $n === 0
                    ? 'Course Pre Requisite'
                    : 'Unit ' . $n
            ]);
        }


        // Remove only the automatic Announcements forum.
        // Other forum types are not affected.

        $cms = $DB->get_fieldset_sql(
            "SELECT cm.id
               FROM {course_modules} cm
               JOIN {modules} m ON m.id = cm.module
               JOIN {forum} f
                 ON f.id = cm.instance
                AND f.course = cm.course
              WHERE cm.course = :id
                AND m.name = :module
                AND f.type = :type",
            [
                'id' => $id,
                'module' => 'forum',
                'type' => 'news'
            ]
        );

        foreach ($cms as $cmid) {

            \core_courseformat\formatactions::cm($id)
                ->delete((int)$cmid, false);
        }

        rebuild_course_cache($id, true);


        // Verify the requested structure.

        if (
            (int)$DB->count_records(
                'course_sections',
                ['course' => $id]
            ) !== 6
        ) {
            access::fail(
                'The requested six-section course structure '
                . 'could not be verified.'
            );
        }

        if (
            $DB->record_exists(
                'forum',
                ['course' => $id, 'type' => 'news']
            )
        ) {
            access::fail(
                'The default Announcements forum '
                . 'could not be removed.'
            );
        }
    }


    // Validate ownership, permissions and course data
    // before allowing automatic actual course deletion.

    public static function deletable_course(
        \stdClass $row
    ): \stdClass {

        global $DB, $CFG;

        require_once($CFG->libdir . '/enrollib.php');


        // Never automatically delete imported or
        // independently managed actual courses.

        if (
            ($row->origin ?? 'generated') !== 'generated'
            || !$row->enrolid
            || !$row->userenrolid
        ) {
            access::fail(
                'Imported or unverified courses must be '
                . 'reviewed and deleted through LMS course administration.'
            );
        }


        $course = $DB->get_record(
            'course',
            ['id' => $row->courseid]
        );

        if (
            !$course
            || (int)$course->id === SITEID
            || (int)$course->category !== (int)$row->categoryid
        ) {
            access::fail(
                'The actual course is missing or has moved. '
                . 'Administrator review is required.'
            );
        }


        // Retain previous academic-year restrictions.

        $entry = catalogue::require_course(
            (int)$row->catalogueid
        );

        rollover::require_assignment(
            academic::scope(
                (int)$entry->categoryid
            )['yearid']
        );

        rollover::require_assignment(
            academic::scope(
                (int)$course->category
            )['yearid']
        );


        $context = \context_course::instance(
            (int)$course->id
        );

        require_capability(
            'moodle/course:delete',
            $context
        );


        // Never delete a shared actual course.

        if (
            (int)$DB->count_records(
                catalogue::ASSIGNMENTS,
                ['courseid' => $course->id]
            ) !== 1
        ) {
            access::fail(
                'This actual course is shared by multiple '
                . 'assignment records.'
            );
        }


        // Verify the tracked manual enrolment instance.

        if (
            !$DB->record_exists('enrol', [
                'id' => $row->enrolid,
                'courseid' => $course->id,
                'enrol' => 'manual'
            ])
        ) {
            access::fail(
                'The tracked enrolment instance '
                . 'cannot be verified.'
            );
        }


        $ue = $DB->get_record(
            'user_enrolments',
            [
                'id' => $row->userenrolid,
                'enrolid' => $row->enrolid,
                'userid' => $row->userid
            ]
        );

        $expected = $row->active
            ? ENROL_USER_ACTIVE
            : ENROL_USER_SUSPENDED;

        if (!$ue || (int)$ue->status !== $expected) {

            access::fail(
                'The tracked instructor enrolment has changed.'
            );
        }


        // Verify the role originally granted by the plugin.

        $role = [
            'contextid' => $context->id,
            'userid' => $row->userid,
            'roleid' => $row->roleid,
            'component' => config::COMPONENT,
            'itemid' => $row->userenrolid
        ];

        $owned = $DB->record_exists(
            'role_assignments',
            $role
        );

        if ($owned !== (bool)$row->active) {

            access::fail(
                'The tracked instructor role has changed.'
            );
        }


        // Protect independent course-level role assignments.

        if (
            $DB->count_records(
                'role_assignments',
                ['contextid' => $context->id]
            ) > ($owned ? 1 : 0)
        ) {
            access::fail(
                'The course contains other direct role assignments. '
                . 'Administrator review is required.'
            );
        }


        // Protect every other enrolment, including
        // suspended student enrolments.

        if (
            $DB->record_exists_sql(
                "SELECT 1
                   FROM {user_enrolments} ue
                   JOIN {enrol} e ON e.id = ue.enrolid
                  WHERE e.courseid = :courseid
                    AND ue.id <> :tracked",
                [
                    'courseid' => $course->id,
                    'tracked' => $row->userenrolid
                ]
            )
        ) {
            access::fail(
                'The course has other enrolments, including '
                . 'suspended enrolments. It cannot be automatically deleted.'
            );
        }


        // Protect grades, feedback and completion data.

        if (
            $DB->record_exists_sql(
                "SELECT 1
                   FROM {grade_grades} g
                   JOIN {grade_items} i ON i.id = g.itemid
                  WHERE i.courseid = :id
                    AND (
                        g.userid <> :userid
                        OR g.rawgrade IS NOT NULL
                        OR g.finalgrade IS NOT NULL
                        OR (
                            g.feedback IS NOT NULL
                            AND g.feedback <> :empty
                        )
                    )",
                [
                    'id' => $course->id,
                    'userid' => $row->userid,
                    'empty' => ''
                ]
            )
            || $DB->record_exists_select(
                'course_completions',
                'course = :id AND
                    (userid <> :userid OR timecompleted > 0)',
                [
                    'id' => $course->id,
                    'userid' => $row->userid
                ]
            )
        ) {
            access::fail(
                'The course contains grade or completion records. '
                . 'Administrator review is required.'
            );
        }


        // Protect instructional section content.

        foreach (
            $DB->get_records(
                'course_sections',
                ['course' => $course->id],
                '',
                'id,summary'
            ) as $section
        ) {
            if (trim((string)$section->summary) !== '') {

                access::fail(
                    'The course contains section content. '
                    . 'Administrator review is required.'
                );
            }
        }


        // Older generated courses may contain an empty
        // automatic Announcements forum. Allow that,
        // but protect other activities and discussions.

        $modules = $DB->get_records_sql(
            "SELECT cm.id, m.name, cm.instance
               FROM {course_modules} cm
               JOIN {modules} m ON m.id = cm.module
              WHERE cm.course = :id",
            ['id' => $course->id]
        );

        foreach ($modules as $cm) {

            if (
                $cm->name !== 'forum'
                || !$DB->record_exists('forum', [
                    'id' => $cm->instance,
                    'course' => $course->id,
                    'type' => 'news'
                ])
                || $DB->record_exists(
                    'forum_discussions',
                    ['forum' => $cm->instance]
                )
            ) {
                access::fail(
                    'The course contains activities or forum discussions. '
                    . 'Administrator review is required.'
                );
            }
        }

        return $course;
    }


    // Determine whether the Unassign action is available.

    public static function can_unassign(
        \stdClass $row
    ): bool {

        try {

            self::deletable_course($row);

            return true;

        } catch (\Throwable $e) {

            return false;
        }
    }


    // Delete through the native LMS API.
    // Caller must own the shared catalogue write lock.
    //
    // Do not attempt to roll back the native course
    // deletion using a database transaction.

    public static function delete_generated(
        \stdClass $row
    ): void {

        global $DB, $CFG;

        require_once($CFG->dirroot . '/course/lib.php');

        $course = self::deletable_course($row);

        $id = (int)$course->id;

        if (
            !delete_course($course, false)
            || $DB->record_exists('course', ['id' => $id])
        ) {
            access::fail(
                'Actual course deletion did not complete. '
                . 'Check the course before retrying.'
            );
        }


        // Idempotent fallback in addition to event handling.

        self::forget_course($id);
    }


    // New unassignment behaviour:
    // delete actual course and remove relationship.

    public static function unassign(int $id): array {

        global $DB;

        $lock = access::lock();

        try {

            $row = $DB->get_record(
                catalogue::ASSIGNMENTS,
                ['id' => $id]
            );

            if (!$row) {

                access::fail(
                    'This instructor relationship no longer exists. '
                    . 'Refresh the page.'
                );
            }


            if (
                !$DB->record_exists(
                    'course',
                    ['id' => $row->courseid]
                )
            ) {

                self::forget_course(
                    (int)$row->courseid
                );

            } else {

                self::delete_generated($row);
            }


            return [
                'assignmentid' => $id,
                'active' => false,
                'coursedeleted' => true,
                'otheractiveenrolment' => false
            ];

        } finally {

            $lock->release();
        }
    }
}
`);


// ==================================================
// REGISTER COURSE DELETION EVENT
// ==================================================

replace(
    'db/events.php',
    '$observers = [',
    raw`$observers = [
    [
        'eventname' => '\core\event\course_deleted',
        'callback' => '\local_facultymanager\local\lifecycle::course_deleted',
    ],`
);


// ==================================================
// UPDATE ASSIGNMENT SERVICE
// ==================================================

const a = 'classes/local/assignment.php';


// Remove stale relationships before checking
// whether an instructor is already assigned.

replace(
    a,
    '                if ($existing && $existing->active) {',
    raw`                if ($existing && !$DB->record_exists('course', ['id' => $existing->courseid])) {
                    lifecycle::forget_course((int)$existing->courseid);
                    $existing = false;
                }
                if ($existing && $existing->active) {`
);


// Handle previously suspended courses safely.

between(
    a,
    '                if ($existing) {\n                    $pending[]',
    '                require_capability(',
    raw`                if ($existing) {
                    access::fail('A previously unassigned actual course still exists. Delete it from Assigned Instructors (Unassigned filter) before assigning again.');
                }
`
);


// Remove old course reactivation behaviour.

between(
    a,
    "                        if (!empty($item['existing'])) {",
    '                        $shortname = ',
    ''
);


// Enforce course format, section count and news settings.

replace(
    a,
    "                            'summaryformat' => FORMAT_HTML,",
    raw`                            'summaryformat' => FORMAT_HTML,
                            'format' => 'topics',
                            'numsections' => 5,
                            'newsitems' => 0,`
);


// Initialize course structure before assigning instructor.

replace(
    a,
    '                        images::copy_to_course(',
    '                        lifecycle::prepare_course($course);\n\n'
    + '                        images::copy_to_course('
);


// ==================================================
// UPDATE COURSE CATALOGUE SERVICE
// ==================================================

const c = 'classes/local/catalogue.php';


// Count only assignments whose actual course exists.

between(
    c,
    '        $count ??= (int) $DB->count_records(',
    '        return [',
    raw`        $count ??= (int)$DB->count_records_sql(
            "SELECT COUNT(a.id) FROM {local_fm_assignment} a JOIN {course} c ON c.id = a.courseid
              WHERE a.catalogueid = :id AND a.active = 1", ['id' => $course->id]);

`
);


// Enable catalogue deletion when no active
// instructor relationships remain.

replace(
    c,
    raw`'candelete' => $scope['cataloguewritable'] && !(int) $course->everassigned && !$DB->record_exists(self::ASSIGNMENTS, ['catalogueid' => $course->id]),`,
    raw`'candelete' => $scope['cataloguewritable'] && $count === 0,`
);


// Correct assignment counts in catalogue tree.

replace(
    c,
    raw`"SELECT catalogueid, COUNT(id)
                   FROM {local_fm_assignment}
                  WHERE catalogueid $countsql AND active = 1
               GROUP BY catalogueid",`,
    raw`"SELECT a.catalogueid, COUNT(a.id)
                   FROM {local_fm_assignment} a JOIN {course} c ON c.id = a.courseid
                  WHERE a.catalogueid $countsql AND a.active = 1
               GROUP BY a.catalogueid",`
);


// Replace the old permanent assignment-history restriction.
//
// If older suspended actual courses remain,
// validate every course before deleting any of them.

between(
    c,
    '            if ($course->everassigned ||',
    '            $transaction = $DB->start_delegated_transaction();',
    raw`            lifecycle::prune_missing($id);

            $rows = $DB->get_records(
                self::ASSIGNMENTS,
                ['catalogueid' => $id]
            );

            foreach ($rows as $row) {
                if ($row->active) {
                    access::fail('Unassign all instructors before deleting this catalogue entry.');
                }

                lifecycle::deletable_course($row);
            }

            foreach ($rows as $row) {
                lifecycle::delete_generated($row);
            }

            if ($DB->record_exists(self::ASSIGNMENTS, ['catalogueid' => $id])) {
                access::fail('Some course relationships remain. Reload the catalogue and review them.');
            }

`
);


// Exclude missing actual courses from assigned course IDs.

between(
    c,
    '    public static function assigned_ids(int $userid): array {',
    '    public static function assignment_tree(',
    raw`    public static function assigned_ids(int $userid): array {

        global $DB;

        return array_map('intval', $DB->get_fieldset_sql(
            "SELECT a.catalogueid
               FROM {local_fm_assignment} a
               JOIN {course} c ON c.id = a.courseid
              WHERE a.userid = :userid AND a.active = 1",
            ['userid' => $userid]
        ));
    }

`
);


// Exclude deleted actual courses from instructor results.

replace(
    c,
    '          LEFT JOIN {course} c ON c.id = a.courseid',
    '               JOIN {course} c ON c.id = a.courseid'
);


// ==================================================
// UPDATE EXISTING COURSE MIGRATION
// ==================================================

const m = 'classes/local/migration.php';


// Ignore stale relationships in migration preview.

replace(
    m,
    '                if ($prior) {\n'
    + '                    if ((int) $prior->courseid',

    '                if ($prior && $DB->record_exists(\'course\', '
    + '[\'id\' => $prior->courseid])) {\n'
    + '                    if ((int) $prior->courseid'
);


// Repair stale records before committing migration.

replace(
    m,
    '            $group = self::group($courses, self::roles());',

    '            lifecycle::prune_missing();\n'
    + '            $group = self::group($courses, self::roles());'
);


// ==================================================
// PRESERVE SINGLE-SEMESTER ACADEMIC YEAR SUPPORT
// ==================================================

const r = 'classes/local/rollover.php';

if (
    read(r).includes(
        "if (count(array_filter($year['semesters']"
    )
) {

    between(
        r,
        "            if (count(array_filter($year['semesters']",
        "            $choices[$year['id']]",
        raw`            if (!self::has_valid_semesters($year)) {
                continue;
            }
`
    );


    replace(
        r,
        '    private static function semester(array $year, string $code): array {',

        raw`    private static function has_valid_semesters(array $year): bool {

        $counts = array_count_values(
            array_column($year['semesters'], 'code')
        );

        $odd = $counts['odd'] ?? 0;
        $even = $counts['even'] ?? 0;

        return $odd <= 1
            && $even <= 1
            && $odd + $even >= 1;
    }


    private static function semester(array $year, string $code): array {`
    );


    replace(
        r,
        "        self::semester($target, 'odd');\n"
        + "        self::semester($target, 'even');",

        raw`        if (!self::has_valid_semesters($target)) {
            access::fail('The selected year must contain at least one recognized, unambiguous semester.');
        }`
    );


    replace(
        r,
        "        if ($source) {\n"
        + "            self::semester($source, 'odd');\n"
        + "            self::semester($source, 'even');\n"
        + "        }",

        raw`        if ($source && !self::has_valid_semesters($source)) {
            access::fail('The preceding year contains missing or ambiguous semester configuration.');
        }`
    );
}


// ==================================================
// MANAGEMENT ROLE PERMISSIONS
// ==================================================

set('classes/local/management_roles.php', raw`<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class management_roles {

    public const ROLES = [
        'authority',
        'deans',
        'hods',
        'pcs'
    ];


    // Grant only the plugin's management capability.
    //
    // Do not grant unrestricted core course permissions.
    // Existing explicit permissions are retained.

    public static function grant(): array {

        global $DB;

        $cap = 'local/facultymanager:manage';

        if (!get_capability_info($cap, false)) {

            return [
                'status' =>
                    'Capability not registered; complete upgrade first.'
            ];
        }

        $context = \context_system::instance();

        $ids = [];

        $report = [];


        foreach (self::ROLES as $shortname) {

            $role = $DB->get_record(
                'role',
                ['shortname' => $shortname]
            );

            if (
                !$role
                || $role->shortname !== $shortname
                || !in_array(
                    CONTEXT_SYSTEM,
                    array_map(
                        'intval',
                        get_role_contextlevels($role->id)
                    ),
                    true
                )
            ) {
                $report[$shortname] =
                    'Missing role or System context not enabled';

                continue;
            }


            assign_capability(
                $cap,
                CAP_ALLOW,
                (int)$role->id,
                $context->id,
                false
            );


            $permission = $DB->get_field(
                'role_capabilities',
                'permission',
                [
                    'contextid' => $context->id,
                    'roleid' => $role->id,
                    'capability' => $cap
                ]
            );

            $report[$shortname] =
                (int)$permission === CAP_ALLOW
                    ? 'Allowed'
                    : 'Existing explicit permission retained';

            if ((int)$permission === CAP_ALLOW) {

                $ids[] = (int)$role->id;
            }
        }


        // Custom Pages has an independent role allowlist.
        // Add the four management roles without removing
        // other existing selections.

        foreach (
            $DB->get_records(
                'local_custompages_pages',
                [
                    'provider' => config::COMPONENT,
                    'providerslug' => 'faculty-management'
                ]
            ) as $page
        ) {

            foreach ($ids as $id) {

                $key = [
                    'pageid' => $page->id,
                    'roleid' => $id
                ];

                if (
                    !$DB->record_exists(
                        'local_custompages_roles',
                        $key
                    )
                ) {
                    $DB->insert_record(
                        'local_custompages_roles',
                        (object)$key
                    );
                }
            }
        }

        return $report;
    }
}
`);


// ==================================================
// DATABASE UPGRADE
// ==================================================

const u = 'db/upgrade.php';

replace(
    u,
    '    return true;\n}',

    raw`    if ($oldversion < 2026120700) {

        // Remove relationships to actual courses
        // deleted before this observer was introduced.

        \local_facultymanager\local\lifecycle::prune_missing();


        // Enable existing institutional management roles.

        \local_facultymanager\local\management_roles::grant();


        upgrade_plugin_savepoint(
            true,
            2026120700,
            'local',
            'facultymanager'
        );
    }

    return true;
}`
);


// ==================================================
// COMPLETE VERSION.PHP
// ==================================================

set('version.php', raw`<?php

defined('MOODLE_INTERNAL') || die();

$plugin->component = 'local_facultymanager';

$plugin->version = 2026120700;

$plugin->requires = 2026042000;

$plugin->dependencies = [
    'local_custompages' => 2026102500
];

$plugin->maturity = MATURITY_ALPHA;

$plugin->release = '0.5.0-alpha';
`);


// ==================================================
// ASSIGNED INSTRUCTORS INTERFACE
// ==================================================

const p = 'react/pages/AssignedInstructors.jsx';


// Updated success message.

between(
    p,
    '            setNotice(\n\n                result.otheractiveenrolment',
    '\n\n            try {',

    raw`            setNotice('Instructor relationship removed and the actual LMS course deleted. The Course Catalogue entry remains.');`
);


// Updated destructive-operation confirmation.

between(
    p,
    '                                    The tracked enrolment will be suspended',
    '\n\n                                </p>',

    raw`                                    This deletes the actual LMS course, its tracked enrolment,
                                    and its assignment history. The Course Catalogue entry remains.
                                    Courses containing other enrolments, grades or content are protected.
                                    This action cannot be undone through this plugin.`
);


// Update action tooltip.

replace(
    p,
    "'Suspend tracked enrolment'",
    "'Delete actual course and instructor relationship'"
);


// Allow removal of older suspended actual courses.

between(
    p,
    "                                                        {row.assignmentstatus === 'unassigned' ? (",
    '                                                            <button\n',
    ''
);


replace(
    p,
    '                                                            </button>\n\n'
    + '                                                        )}\n\n\n'
    + '                                                        {row.assignmentstatus',

    '                                                            </button>\n\n'
    + '                                                        {row.assignmentstatus'
);


replace(
    p,
    '                                                                Unassign\n',

    "                                                                {row.assignmentstatus === 'unassigned' ? 'Delete Old Course' : 'Unassign'}\n"
);


replace(
    p,
    "                                                        {row.assignmentstatus !== 'unassigned'\n"
    + '                                                            && !row.canunassign',

    '                                                        {!row.canunassign'
);


replace(
    p,
    "'Ownership review required'",
    "'Course content, ownership or permission review required'"
);


// Update explanatory information.

between(
    p,
    '                        Unassignment retains the original LearningPlex course.',
    '\n\n                        {!live',

    raw`                        Unassignment deletes an eligible plugin-generated actual course and removes its
                        instructor relationship. The Course Catalogue entry is retained for a fresh assignment.
                        Imported, shared or non-empty courses require administrator review. Native course deletion
                        also removes the relationship. Deleted relationships no longer appear in assignment history.`
);


// ==================================================
// COURSE CATALOGUE INTERFACE
// ==================================================

const q = 'react/pages/CourseCatalogue.jsx';

replace(
    q,
    'and its catalogue image? This cannot be undone. No LearningPlex course will be deleted.',

    'and its catalogue image? Any eligible leftover generated actual courses and their assignment history will also be deleted. Active assignments and protected courses prevent deletion. This cannot be undone through this plugin.'
);


replace(
    'react/components/CatalogueTree.jsx',

    "'Assignment history exists. Archive instead.'",

    "'Unassign all instructors or check academic-year restrictions.'"
);


// ==================================================
// ASSIGN COURSES INTERFACE
// ==================================================

const s = 'react/pages/AssignCourses.jsx';

replace(
    s,
    'Previously unassigned courses\n'
    + '                                will be reactivated when eligible.',

    'A new actual LMS course will be created for each new assignment.'
);


// Remove the old reactivation count.

replace(
    s,
    "                                {' '}{result.reactivated?.length || 0}\n"
    + "                                {' '}existing course(s) reactivated.\n",
    ''
);


// Remove the old reactivated-courses results section.

between(
    s,
    '                            {result.reactivated?.length > 0 && (',
    '                            {result.skipped.length > 0 && (',
    ''
);


// ==================================================
// STANDALONE PREVIEW API
// ==================================================

const mock = 'react/data/mockAssignmentApi.js';


// Allow catalogue deletion when no active assignments exist.

replace(
    mock,

    'getCategoryScope(course.categoryid).cataloguewritable && getCourseAssignments(course.id).length === 0',

    "getCategoryScope(course.categoryid).cataloguewritable && !getCourseAssignments(course.id).some(a => a.assignmentstatus === 'active')"
);


replace(
    mock,

    "            if (getCourseAssignments(course.id).length) throw new Error('This virtual course has assignment history. Archive it instead.');",

    raw`            const links = getCourseAssignments(course.id);

            if (links.some(a =>
                a.assignmentstatus === 'active'
                || a.origin === 'imported'
            )) {
                throw new Error('Active or imported relationships prevent deletion.');
            }

            for (const a of links) {
                assignments.delete(a.catalogueid + ':' + a.userid);
            }`
);


// Remove assignments entirely on unassignment.

replace(
    mock,
    "            row.assignmentstatus = 'unassigned';\n"
    + '            row.canunassign = false;\n'
    + "            row.history.push({ action: 'unassigned', actor: 'Preview administrator', timecreated: Math.floor(Date.now()/1000) });",

    "            assignments.delete(row.catalogueid + ':' + row.userid);\n"
);


replace(
    mock,

    'return { assignmentid: row.assignmentid, active: false, otheractiveenrolment: false };',

    'return { assignmentid: row.assignmentid, active: false, coursedeleted: true, otheractiveenrolment: false };'
);


// Reject old suspended relationships until cleaned up.

between(
    mock,
    "                if (prior?.assignmentstatus === 'unassigned' &&",
    '            }\n\n\n            const created',

    raw`                if (prior?.assignmentstatus === 'unassigned') {
                    throw new Error('Delete the previous actual course before assigning again.');
                }
`
);


// Fresh assignments no longer reactivate an old course.

between(
    mock,
    "                if (prior?.assignmentstatus === 'unassigned') {\n"
    + '                    if (prior.type',

    '                if (assignments.has(key))',
    ''
);


replace(
    'react/data/mockData.js',
    "from '../utils/roleLabels';",
    "from '../utils/roleLabels.js';"
);


// ==================================================
// COURSE CATALOGUE TERMINOLOGY
// ==================================================
//
// Internal identifiers and database fields are retained.
// Existing user-entered course data is not modified.


function catalogueWords(text) {

    const pairs = [

        [
            /\bvirtual\s+course\s+catalogue\b/gi,
            'course catalogue'
        ],

        [
            /\bvirtual\s+catalogue\b/gi,
            'course catalogue'
        ],

        [
            /\bvirtual\s+course\s+group(s)?\b/gi,
            'course catalogue group$1'
        ],

        [
            /\bvirtual\s+course\(s\)/gi,
            'course catalogue entries'
        ],

        [
            /\bvirtual\s+courses\b/gi,
            'course catalogue entries'
        ],

        [
            /\bvirtual\s+course\b/gi,
            'course catalogue entry'
        ]

    ];


    for (const [pattern, replacement] of pairs) {

        text = text.replace(
            pattern,
            (match, plural) => {

                const value = replacement.replace(
                    '$1',
                    plural === 's' ? 's' : ''
                );

                if (/^Virtual Course/.test(match)) {

                    return value.replace(
                        /\b\w/g,
                        ch => ch.toUpperCase()
                    );
                }

                return /^[A-Z]/.test(match)
                    ? value[0].toUpperCase() + value.slice(1)
                    : value;
            }
        );
    }

    return text.replace(
        /proposed virtual\s+courses/g,
        'proposed course catalogue entries'
    );
}


function walk(dir) {

    for (
        const e of fs.readdirSync(
            path.join(root, dir),
            { withFileTypes: true }
        )
    ) {

        const f = dir + '/' + e.name;

        if (e.isDirectory()) {

            walk(f);

        } else if (/\.(php|jsx|js|xml)$/.test(e.name)) {

            const old = read(f);

            const next = catalogueWords(old);

            if (old !== next) {

                set(f, next);
            }
        }
    }
}


for (const dir of [

    'classes',
    'db',
    'lang',
    'react/components',
    'react/pages',
    'react/utils',
    'react/data'

]) {
    walk(dir);
}


for (const f of [
    'ajax.php',
    'settings.php',
    'react/app.jsx'
]) {

    const old = read(f);

    const next = catalogueWords(old);

    if (old !== next) {
        set(f, next);
    }
}


// ==================================================
// BACKUP ORIGINAL FILES
// ==================================================
//
// All transformations must succeed before files are
// written to the actual development project.


const backup = path.join(
    root,
    '..',
    'facultymanager-before-0.5.0-' + Date.now()
);


for (const [f] of files) {

    const target = path.join(root, f);

    if (fs.existsSync(target)) {

        const dest = path.join(backup, f);

        fs.mkdirSync(
            path.dirname(dest),
            { recursive: true }
        );

        fs.copyFileSync(target, dest);
    }
}


// ==================================================
// WRITE COMPLETE REPLACEMENT FILES
// ==================================================

for (const [f, text] of files) {

    const target = path.join(root, f);

    fs.mkdirSync(
        path.dirname(target),
        { recursive: true }
    );

    fs.writeFileSync(target, text, 'utf8');

    console.log('Updated: ' + f);
}


console.log('Backup: ' + backup);

console.log(
    'Updated ' + files.size
    + ' source files. Run npm run build or package-install.mjs.'
);