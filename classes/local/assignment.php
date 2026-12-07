<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class assignment {

    private static function token(
        string $value,
        string $separator = '_'
    ): string {

        $value = \core_text::strtolower(trim($value));

        $value = preg_replace(
            '/[^\p{L}\p{N}\-]+/u',
            $separator,
            $value
        );

        return trim($value, '_-');
    }

    public static function summary(
        string $instructor,
        string $overview
    ): string {

        $overview = catalogue::overview($overview);

        $safeinstructor = htmlspecialchars(
            $instructor,
            ENT_QUOTES | ENT_SUBSTITUTE,
            'UTF-8'
        );

        $safeoverview = htmlspecialchars(
            $overview,
            ENT_QUOTES | ENT_SUBSTITUTE,
            'UTF-8'
        );

        return '<p><strong>Course Instructor:</strong> '
            . $safeinstructor
            . '</p>'
            . '<p><strong>Course Overview:</strong> '
            . nl2br($safeoverview, false)
            . '</p>';
    }

    private static function shortname(
        \stdClass $virtual,
        \stdClass $user,
        array $scope,
        int $suffix
    ): string {

        $prefix = config::year_prefix();

        $yearname = trim($scope['yearname']);

        $yearname = trim(substr(
            $yearname,
            strlen($prefix)
        ));

        $coursepart = self::token($virtual->fullname);

        $yearpart = self::token($yearname);

        $semesterpart = $scope['semestercode'];

        $staffpart = self::token(staff::name($user), '');

        if (
            $coursepart === ''
            || $yearpart === ''
            || $staffpart === ''
        ) {
            access::fail(
                'Unable to generate a valid LearningPlex course short name.'
            );
        }

        $end = '_'
            . $yearpart
            . '_'
            . $semesterpart
            . '_'
            . $staffpart
            . ($suffix > 0 ? '_' . $suffix : '');

        $room = 255 - \core_text::strlen($end);

        if ($room < 1) {
            access::fail('Generated course short name is too long.');
        }

        $name = rtrim(
            \core_text::substr($coursepart, 0, $room),
            '_'
        );

        return $name . $end;
    }

    private static function available_shortname(
        \stdClass $virtual,
        \stdClass $user,
        array $scope
    ): string {

        global $DB;

        for ($suffix = 0; $suffix < 10000; $suffix++) {

            $shortname = self::shortname(
                $virtual,
                $user,
                $scope,
                $suffix
            );

            if (!$DB->record_exists(
                'course',
                ['shortname' => $shortname]
            )) {
                return $shortname;
            }
        }

        access::fail('Unable to find an available course short name.');
    }

    private static function enrol(
        \stdClass $course,
        int $userid,
        int $roleid
    ): array {

        global $DB;

        $context = \context_course::instance($course->id);

        require_capability('moodle/role:assign', $context);

        require_capability('enrol/manual:enrol', $context);

        if (!array_key_exists(
            $roleid,
            get_assignable_roles($context)
        )) {
            access::fail(
                'Your account cannot assign the configured instructor role.'
            );
        }

        $manual = enrol_get_plugin('manual');

        if (!$manual || !enrol_is_enabled('manual')) {
            access::fail('Manual enrolment is disabled.');
        }

        $instances = $DB->get_records(
            'enrol',
            [
                'courseid' => $course->id,
                'enrol' => 'manual',
                'status' => ENROL_INSTANCE_ENABLED,
            ],
            'id ASC'
        );

        $instance = reset($instances);

        if (!$instance) {

            require_capability(
                'moodle/course:enrolconfig',
                $context
            );

            require_capability(
                'enrol/manual:config',
                $context
            );

            $instanceid = $manual->add_instance(
                $course,
                [
                    'status' => ENROL_INSTANCE_ENABLED,
                    'roleid' => $roleid,
                ]
            );

            if (!$instanceid) {
                access::fail('Unable to enable manual enrolment.');
            }

            $instance = $DB->get_record(
                'enrol',
                ['id' => $instanceid],
                '*',
                MUST_EXIST
            );
        }

        if ($DB->record_exists('user_enrolments', ['enrolid' => $instance->id, 'userid' => $userid])) {
            access::fail('An existing enrolment needs administrator review.');
        }
        $manual->enrol_user(
            $instance,
            $userid,
            null,
            time(),
            0,
            ENROL_USER_ACTIVE
        );

        $ue = $DB->get_record('user_enrolments', ['enrolid' => $instance->id, 'userid' => $userid], '*', MUST_EXIST);
        // Own the role assignment explicitly, independent of other course roles.
        role_assign($roleid, $userid, $context->id, config::COMPONENT, $ue->id);
        if (!is_enrolled($context, $userid, '', true)) {
            access::fail('Instructor enrolment verification failed.');
        }

        if (!$DB->record_exists('role_assignments', ['roleid' => $roleid, 'userid' => $userid,
            'contextid' => $context->id, 'component' => config::COMPONENT, 'itemid' => $ue->id])) {
            access::fail('Instructor role assignment verification failed.');
        }
        return ['enrolid' => (int) $instance->id, 'userenrolid' => (int) $ue->id];
    }

    public static function run(
        string $type,
        int $userid,
        int $yearid,
        int $semesterid,
        array $ids
    ): array {

        global $CFG, $DB, $USER;

        require_once($CFG->dirroot . '/course/lib.php');

        require_once($CFG->libdir . '/enrollib.php');

        require_once($CFG->libdir . '/filelib.php');

        if (!enrol_is_enabled('manual')) {
            access::fail(
                'Enable the LearningPlex manual enrolment plugin before assigning courses.'
            );
        }

        $roleid = config::role($type, true);

        if (!$ids || count($ids) > 100) {
            access::fail('Select between 1 and 100 courses.');
        }

        foreach ($ids as $id) {

            if (!is_int($id) || $id <= 0) {
                access::fail('Invalid course catalogue entry selection.');
            }
        }

        $ids = array_values(array_unique($ids));

        academic::require_scope($yearid, $semesterid);

        $lock = access::lock();

        try {

            rollover::require_assignment($yearid);
            $user = staff::require_user($type, $userid);

            $instructorname = fullname($user);

            if (
                $instructorname === ''
                || \core_text::strlen($instructorname) > 255
            ) {
                access::fail('Invalid instructor full name.');
            }

            $pending = [];
            $skipped = [];
            $created = [];
            $reactivated = [];

            // Validate all selected courses before writing.

            foreach ($ids as $id) {

                $virtual = catalogue::require_course($id);

                $scope = academic::require_category(
                    (int) $virtual->categoryid,
                    $yearid,
                    $semesterid
                );

                if (!$virtual->active) {
                    access::fail('A selected course catalogue entry is archived.');
                }

                $existing = $DB->get_record(
                    catalogue::ASSIGNMENTS,
                    [
                        'catalogueid' => $id,
                        'userid' => $userid,
                    ]
                );

                if ($existing && !$DB->record_exists('course', ['id' => $existing->courseid])) {
                    lifecycle::forget_course((int)$existing->courseid);
                    $existing = false;
                }
                if ($existing && $existing->active) {

                    $skipped[] = [
                        'catalogueid' => $id,
                        'fullname' => $virtual->fullname,
                        'courseid' => (int) $existing->courseid,
                        'message' => 'Already assigned.',
                    ];

                    continue;
                }

                if ($existing) {
                    access::fail('A previously unassigned actual course still exists. Delete it from Assigned Instructors (Unassigned filter) before assigning again.');
                }
                require_capability(
                    'moodle/course:create',
                    \context_coursecat::instance(
                        (int) $virtual->categoryid
                    )
                );

                catalogue::overview($virtual->overview);

                if (!images::get($id)) {
                    access::fail(
                        'Missing course image for ' . $virtual->fullname
                    );
                }

                $pending[] = [
                    'virtual' => $virtual,
                    'scope' => $scope,
                ];
            }

            // One database transaction for the selected new assignments.

            if ($pending) {

                $transaction = $DB->start_delegated_transaction();

                try {

                    foreach ($pending as $item) {

                        $virtual = $item['virtual'];

                        $scope = $item['scope'];
                        $shortname = self::available_shortname(
                            $virtual,
                            $user,
                            $scope
                        );

                        $summary = self::summary(
                            $instructorname,
                            $virtual->overview
                        );

                        // Use LearningPlex's native course creation function.

                        $course = create_course((object) [
                            'category' => (int) $virtual->categoryid,
                            'fullname' => $virtual->fullname,
                            'shortname' => $shortname,
                            'summary' => $summary,
                            'summaryformat' => FORMAT_HTML,
                            'format' => 'topics',
                            'numsections' => 5,
                            'newsitems' => 0,
                            'visible' => 1,
                            'startdate' => time(),
                            'enddate' => 0,
                        ]);

                        require_capability(
                            'moodle/course:visibility',
                            \context_course::instance($course->id)
                        );

                        lifecycle::prepare_course($course);

                        images::copy_to_course(
                            (int) $virtual->id,
                            (int) $course->id
                        );

                        $ownership = self::enrol(
                            $course,
                            $userid,
                            $roleid
                        );

                        // Store the historical assignment snapshot.

                        $record = (object) [
                            'catalogueid' => (int) $virtual->id,
                            'userid' => $userid,
                            'courseid' => (int) $course->id,
                            'categoryid' => (int) $virtual->categoryid,
                            'roleid' => $roleid,
                            'stafftype' => $type,
                            'fullname' => $virtual->fullname,
                            'shortname' => $shortname,
                            'instructorname' => $instructorname,
                            'overview' => $virtual->overview,
                            'active' => 1,
                            'enrolid' => $ownership['enrolid'],
                            'userenrolid' => $ownership['userenrolid'],
                            'assignedby' => (int) $USER->id,
                            'timecreated' => time(),
                        ];

                        $assignmentid = $DB->insert_record(catalogue::ASSIGNMENTS, $record);
                        $DB->set_field(catalogue::TABLE, 'everassigned', 1, ['id' => $virtual->id]);
                        lifecycle::record((int) $assignmentid, 'assigned');

                        $created[] = [
                            'catalogueid' => (int) $virtual->id,
                            'userid' => $userid,
                            'type' => $type,
                            'courseid' => (int) $course->id,
                            'categoryid' => (int) $virtual->categoryid,
                            'fullname' => $virtual->fullname,
                            'shortname' => $shortname,
                            'instructorname' => $instructorname,
                            'overview' => $virtual->overview,
                            'summary' => $summary,
                            'summaryformat' => 'html',
                        ];
                    }

                    $transaction->allow_commit();

                } catch (\Throwable $error) {
                    $transaction->rollback($error);
                }
            }

            return [
                'created' => $created,
                'reactivated' => $reactivated,
                'skipped' => $skipped,
                'assignedids' => catalogue::assigned_ids($userid),
                'coursecount' => staff::course_count($userid),
            ];

        } finally {
            $lock->release();
        }
    }
}
