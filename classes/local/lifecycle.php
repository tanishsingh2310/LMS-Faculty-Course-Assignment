<?php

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
