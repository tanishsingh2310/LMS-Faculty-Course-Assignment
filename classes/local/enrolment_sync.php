<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Register existing native LMS enrolments against
 * their corresponding course catalogue entries.
 */
final class enrolment_sync {

    /**
     * Queue synchronization following a native
     * enrolment creation or update event.
     */
    public static function queue(
        \core\event\base $event
    ): void {

        global $DB;

        $courseid = (int)$event->courseid;
        $userid = (int)$event->relateduserid;

        if (
            !$courseid
            || $courseid === SITEID
            || !$userid
        ) {
            return;
        }

        if (!$DB->get_manager()->table_exists(
            new \xmldb_table(catalogue::ASSIGNMENTS)
        )) {
            return;
        }

        // Synchronize only actual courses already
        // registered against the course catalogue.

        $ids = $DB->get_fieldset_sql(
            "SELECT DISTINCT catalogueid
               FROM {local_fm_assignment}
              WHERE courseid = :courseid",
            ['courseid' => $courseid]
        );

        foreach ($ids as $id) {

            $task =
                new \local_facultymanager\task\sync_enrolment_task();

            $task->set_custom_data([
                'catalogueid' => (int)$id,
                'userid' => $userid,
            ]);

            // Allow the native enrolment operation
            // and role assignment to finish.

            $task->set_next_run_time(time() + 30);

            // Avoid duplicate queued tasks.

            \core\task\manager::queue_adhoc_task(
                $task,
                true
            );
        }
    }


    /**
     * Synchronize under the shared catalogue lock.
     */
    public static function sync(
        int $id,
        int $userid = 0
    ): array {

        $lock = access::lock();

        try {

            return self::sync_locked($id, $userid);

        } finally {

            $lock->release();

        }
    }


    /**
     * Synchronize missing instructor relationships.
     *
     * The caller must already hold the shared
     * catalogue-write lock.
     */
    public static function sync_locked(
        int $id,
        int $userid = 0
    ): array {

        global $DB, $CFG;

        require_once($CFG->libdir . '/enrollib.php');

        $result = [
            'added' => 0,
            'conflicts' => 0,
        ];

        $entry = $DB->get_record(
            catalogue::TABLE,
            ['id' => $id]
        );

        if (!$entry) {
            return $result;
        }


        // Preserve academic-year restrictions.

        try {

            $scope = academic::scope(
                (int)$entry->categoryid
            );

        } catch (\moodle_exception $e) {

            if (
                $e->module === config::COMPONENT
                && $e->errorcode === 'invalidrequest'
            ) {
                return $result;
            }

            throw $e;

        }

        if (!$scope['assignmentwritable']) {
            return $result;
        }


        // Find actual courses already associated
        // with this catalogue entry.

        $links = $DB->get_records(
            catalogue::ASSIGNMENTS,
            ['catalogueid' => $id],
            'id ASC'
        );

        if (!$links) {
            return $result;
        }


        // Resolve the existing institutional roles.

        $roles = [];

        foreach (config::TYPES as $type) {

            $roles[config::role($type)] = [
                'type' => $type,
                'roleid' => config::role($type, true),
            ];

        }


        // Existing relationships are preserved.

        $existing = [];
        $sources = [];

        foreach ($links as $link) {

            $existing[(int)$link->userid] = $link;

            $sources[(int)$link->courseid] ??= $link;

        }


        $found = [];


        // Discover actively enrolled instructors
        // in each registered actual course.

        foreach ($sources as $courseid => $snapshot) {

            $course = $DB->get_record(
                'course',
                ['id' => $courseid],
                'id,category,fullname,shortname'
            );

            if (
                !$course
                || $courseid === SITEID
                || (int)$course->category
                    !== (int)$entry->categoryid
            ) {
                continue;
            }


            // Do not automatically register courses
            // linked to multiple catalogue entries.

            if ($DB->record_exists_select(
                catalogue::ASSIGNMENTS,
                'courseid = :courseid
                 AND catalogueid <> :id',
                [
                    'courseid' => $courseid,
                    'id' => $id,
                ]
            )) {

                $result['conflicts']++;

                continue;
            }


            $candidates = self::candidates(
                $courseid,
                $roles,
                $userid
            );


            foreach ($candidates as $uid => $candidate) {

                if (isset($existing[$uid])) {
                    continue;
                }

                $found[$uid][] = $candidate + [
                    'course' => $course,
                    'overview' => $snapshot->overview,
                ];

            }
        }


        // Register the missing relationships without
        // modifying actual courses or enrolments.

        $transaction =
            $DB->start_delegated_transaction();

        try {

            foreach ($found as $uid => $matches) {

                // A person must have one unambiguous
                // instructor classification and source course.

                if (
                    count($matches) !== 1
                    || empty($matches[0]['roleid'])
                ) {

                    $result['conflicts']++;

                    error_log(
                        'Faculty catalogue '
                        . $id
                        . ': ambiguous enrolment for user '
                        . $uid
                    );

                    continue;
                }


                $match = $matches[0];
                $course = $match['course'];


                // Enforce both existing uniqueness rules.

                if (
                    $DB->record_exists(
                        catalogue::ASSIGNMENTS,
                        [
                            'catalogueid' => $id,
                            'userid' => $uid,
                        ]
                    )

                    || $DB->record_exists(
                        catalogue::ASSIGNMENTS,
                        [
                            'courseid' => $course->id,
                            'userid' => $uid,
                        ]
                    )
                ) {
                    continue;
                }


                $name = fullname($match['user']);

                if (
                    $name === ''
                    || \core_text::strlen($name) > 255
                ) {

                    $result['conflicts']++;

                    continue;
                }


                $now = time();


                // Imported origin is intentional.
                //
                // This plugin does not own the native
                // enrolment and must not automatically
                // delete an independently managed course.

                $assignmentid = $DB->insert_record(
                    catalogue::ASSIGNMENTS,
                    (object)[

                        'catalogueid' => $id,

                        'userid' => $uid,

                        'courseid' => $course->id,

                        'categoryid' => $entry->categoryid,

                        'roleid' => $match['roleid'],

                        'stafftype' => $match['type'],

                        'fullname' => $course->fullname,

                        'shortname' => $course->shortname,

                        'instructorname' => $name,

                        'overview' => $match['overview'],

                        'active' => 1,

                        'origin' => 'imported',

                        'enrolid' => 0,

                        'userenrolid' => 0,

                        'assignedby' => 0,

                        'timecreated' => $now,

                    ]
                );


                // Record the automatic registration.
                //
                // Actor ID zero avoids incorrectly
                // attributing the action to an administrator.

                $DB->insert_record(
                    lifecycle::HISTORY,
                    (object)[

                        'assignmentid' => $assignmentid,

                        'action' => 'imported',

                        'actorid' => 0,

                        'timecreated' => $now,

                    ]
                );


                $result['added']++;

            }


            if ($result['added']) {

                $DB->set_field(
                    catalogue::TABLE,
                    'everassigned',
                    1,
                    ['id' => $id]
                );

            }


            $transaction->allow_commit();

        } catch (\Throwable $e) {

            $transaction->rollback($e);

        }


        return $result;

    }


    /**
     * Identify actively enrolled users with one
     * of the configured System-level faculty roles.
     */
    private static function candidates(
        int $courseid,
        array $roles,
        int $userid
    ): array {

        global $DB, $CFG;


        // Only enabled enrolment plugins qualify.

        $plugins = array_keys(
            enrol_get_plugins(true)
        );

        if (!$plugins) {
            return [];
        }


        [$rolein, $params] = $DB->get_in_or_equal(

            array_keys($roles),

            SQL_PARAMS_NAMED,

            'syncrole'

        );


        [$pluginin, $pluginparams] =
            $DB->get_in_or_equal(

                $plugins,

                SQL_PARAMS_NAMED,

                'syncplugin'

            );


        $params += $pluginparams + [

            'systemid' =>
                \context_system::instance()->id,

            'courseid' => $courseid,

            'guestid' =>
                (int)($CFG->siteguest ?? 0),

            'starttime' => time(),

            'endtime' => time(),

        ];


        // Event-based synchronization checks only
        // the user whose enrolment changed.
        //
        // Scheduled reconciliation checks all users.

        $filter = '';

        if ($userid) {

            $filter = ' AND u.id = :userid';

            $params['userid'] = $userid;

        }


        $rows = $DB->get_records_sql(

            "SELECT ra.id AS systemassignmentid,
                    ra.roleid AS systemroleid,
                    u.*

               FROM {role_assignments} ra

               JOIN {user} u
                 ON u.id = ra.userid

              WHERE ra.contextid = :systemid

                AND ra.roleid $rolein

                AND u.deleted = 0

                AND u.suspended = 0

                AND u.confirmed = 1

                AND u.id <> :guestid

                $filter

                AND EXISTS (

                    SELECT 1

                      FROM {user_enrolments} ue

                      JOIN {enrol} e
                        ON e.id = ue.enrolid

                     WHERE ue.userid = u.id

                       AND e.courseid = :courseid

                       AND ue.status = 0

                       AND e.status = 0

                       AND e.enrol $pluginin

                       AND ue.timestart <= :starttime

                       AND (

                           ue.timeend = 0

                           OR ue.timeend > :endtime

                       )

                )

           ORDER BY ra.id",

            $params

        );


        $users = [];
        $types = [];


        foreach ($rows as $row) {

            $uid = (int)$row->id;

            $users[$uid] = $row;

            $mapping =
                $roles[(int)$row->systemroleid];

            $types[$uid][$mapping['type']] =
                $mapping;

        }


        if (!$users) {
            return [];
        }


        // Direct Course-level roles are optional.
        // Use them to detect student participation
        // and resolve ambiguous System roles.

        $context = \context_course::instance(
            $courseid
        );

        $direct = [];
        $students = [];


        $courseroles = $DB->get_records_sql(

            "SELECT ra.id,
                    ra.userid,
                    ra.roleid,
                    r.shortname

               FROM {role_assignments} ra

               JOIN {role} r
                 ON r.id = ra.roleid

              WHERE ra.contextid = :contextid",

            ['contextid' => $context->id]

        );


        foreach ($courseroles as $row) {

            $direct[(int)$row->userid]
                   [(int)$row->roleid] = true;


            if (in_array(
                $row->shortname,
                ['student', 'students'],
                true
            )) {

                $students[(int)$row->userid] = true;

            }

        }


        $result = [];


        foreach ($users as $uid => $user) {

            $possible = $types[$uid];


            $matches = array_filter(

                $possible,

                static fn($mapping) => isset(
                    $direct[$uid][$mapping['roleid']]
                )

            );


            // Exclude explicit student participation
            // without a matching instructor role.

            if (
                isset($students[$uid])
                && !$matches
            ) {
                continue;
            }


            // Use a unique direct instructor role
            // to resolve multiple System roles.

            if (count($matches) === 1) {

                $possible = $matches;

            }


            $result[$uid] = count($possible) === 1

                ? reset($possible) + [
                    'user' => $user,
                ]

                : [
                    'roleid' => 0,
                    'user' => $user,
                ];

        }


        return $result;

    }

}