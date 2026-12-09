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


    /**
     * Generate the actual course summary.
     */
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


    /**
     * Generate a valid actual course short name.
     */
    private static function shortname(
        \stdClass $entry,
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

        $coursepart = self::token(
            $entry->fullname
        );

        $yearpart = self::token(
            $yearname
        );

        $semesterpart = $scope['semestercode'];

        $staffpart = self::token(
            staff::name($user),
            ''
        );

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

            access::fail(
                'Generated course short name is too long.'
            );
        }

        $name = rtrim(
            \core_text::substr(
                $coursepart,
                0,
                $room
            ),
            '_'
        );

        return $name . $end;
    }


    /**
     * Find an available unique course short name.
     */
    private static function available_shortname(
        \stdClass $entry,
        \stdClass $user,
        array $scope
    ): string {

        global $DB;

        for (
            $suffix = 0;
            $suffix < 10000;
            $suffix++
        ) {

            $shortname = self::shortname(
                $entry,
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

        access::fail(
            'Unable to find an available course short name.'
        );
    }


    /**
     * Enrol an instructor into a newly created course.
     */
    private static function enrol(
        \stdClass $course,
        int $userid,
        int $roleid
    ): array {

        global $DB;

        $context = \context_course::instance(
            $course->id
        );

        require_capability(
            'moodle/role:assign',
            $context
        );

        require_capability(
            'enrol/manual:enrol',
            $context
        );

        if (!array_key_exists(
            $roleid,
            get_assignable_roles($context)
        )) {

            access::fail(
                'Your account cannot assign the configured instructor role.'
            );
        }


        // Verify manual enrolment availability.

        $manual = enrol_get_plugin('manual');

        if (
            !$manual
            || !enrol_is_enabled('manual')
        ) {

            access::fail(
                'Manual enrolment is disabled.'
            );
        }


        // Find an existing enabled manual
        // enrolment instance.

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


        // Create a manual enrolment instance
        // when the course does not have one.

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

                access::fail(
                    'Unable to enable manual enrolment.'
                );
            }

            $instance = $DB->get_record(

                'enrol',

                ['id' => $instanceid],

                '*',

                MUST_EXIST
            );
        }


        // Prevent duplicate enrolments.

        if ($DB->record_exists(

            'user_enrolments',

            [
                'enrolid' => $instance->id,
                'userid' => $userid,
            ]

        )) {

            access::fail(
                'An existing enrolment needs administrator review.'
            );
        }


        // Enrol the instructor.

        $manual->enrol_user(

            $instance,

            $userid,

            null,

            time(),

            0,

            ENROL_USER_ACTIVE
        );


        // Retrieve the enrolment created above.

        $ue = $DB->get_record(

            'user_enrolments',

            [
                'enrolid' => $instance->id,
                'userid' => $userid,
            ],

            '*',

            MUST_EXIST
        );


        // Explicitly track the role granted by this
        // plugin independently of other course roles.

        role_assign(

            $roleid,

            $userid,

            $context->id,

            config::COMPONENT,

            $ue->id
        );


        // Verify active enrolment.

        if (!is_enrolled(
            $context,
            $userid,
            '',
            true
        )) {

            access::fail(
                'Instructor enrolment verification failed.'
            );
        }


        // Verify ownership of the role assignment.

        if (!$DB->record_exists(

            'role_assignments',

            [
                'roleid' => $roleid,
                'userid' => $userid,
                'contextid' => $context->id,
                'component' => config::COMPONENT,
                'itemid' => $ue->id,
            ]

        )) {

            access::fail(
                'Instructor role assignment verification failed.'
            );
        }


        return [

            'enrolid' => (int)$instance->id,

            'userenrolid' => (int)$ue->id,

        ];
    }


    /**
     * Assign selected course catalogue entries.
     */
    public static function run(

        string $type,

        int $userid,

        int $yearid,

        int $semesterid,

        array $ids

    ): array {

        global $CFG, $DB, $USER;


        require_once(
            $CFG->dirroot . '/course/lib.php'
        );

        require_once(
            $CFG->libdir . '/enrollib.php'
        );

        require_once(
            $CFG->libdir . '/filelib.php'
        );


        if (!enrol_is_enabled('manual')) {

            access::fail(
                'Enable the LearningPlex manual enrolment plugin before assigning courses.'
            );
        }


        $roleid = config::role(
            $type,
            true
        );


        if (!$ids || count($ids) > 100) {

            access::fail(
                'Select between 1 and 100 courses.'
            );
        }


        foreach ($ids as $id) {

            if (!is_int($id) || $id <= 0) {

                access::fail(
                    'Invalid course catalogue entry selection.'
                );
            }
        }


        $ids = array_values(
            array_unique($ids)
        );


        academic::require_scope(
            $yearid,
            $semesterid
        );


        // Shared catalogue write lock.
        // Prevent simultaneous assignment,
        // deletion, migration and synchronization.

        $lock = access::lock();


        try {

            // Preserve academic-year restrictions.

            rollover::require_assignment(
                $yearid
            );


            // Validate the selected instructor.

            $user = staff::require_user(
                $type,
                $userid
            );


            $instructorname = fullname($user);


            if (
                $instructorname === ''
                || \core_text::strlen(
                    $instructorname
                ) > 255
            ) {

                access::fail(
                    'Invalid instructor full name.'
                );
            }


            $pending = [];

            $skipped = [];

            $created = [];

            // Retained for existing API compatibility.

            $reactivated = [];


            // ======================================
            // VALIDATE ALL SELECTED CATALOGUE COURSES
            // ======================================

            foreach ($ids as $id) {

                $entry = catalogue::require_course(
                    $id
                );


                $scope = academic::require_category(

                    (int)$entry->categoryid,

                    $yearid,

                    $semesterid
                );


                if (!$entry->active) {

                    access::fail(
                        'A selected course catalogue entry is archived.'
                    );
                }


                // ==================================
                // REMOVE STALE COURSE RELATIONSHIPS
                // ==================================
                //
                // If an actual course was manually
                // deleted, remove its obsolete links.

                lifecycle::prune_missing($id);


                // ==================================
                // SYNCHRONIZE NATIVE ENROLMENTS
                // ==================================
                //
                // If the selected instructor was
                // manually enrolled into an actual
                // course associated with this entry,
                // register that relationship first.
                //
                // The shared lock is already held,
                // so use sync_locked().

                $sync = enrolment_sync::sync_locked(

                    $id,

                    $userid
                );


                // Check whether an assignment now
                // exists following synchronization.

                $existing = $DB->get_record(

                    catalogue::ASSIGNMENTS,

                    [
                        'catalogueid' => $id,
                        'userid' => $userid,
                    ]
                );


                // Prevent duplicate actual courses
                // when native enrolment relationships
                // are ambiguous.

                if (
                    !$existing
                    && $sync['conflicts'] > 0
                ) {

                    access::fail(

                        'Existing enrolments contain conflicting '
                        . 'course relationships. Administrator '
                        . 'review is required.'
                    );
                }


                // Already assigned through the plugin
                // or registered from a native enrolment.

                if (
                    $existing
                    && $existing->active
                ) {

                    $skipped[] = [

                        'catalogueid' => $id,

                        'fullname' => $entry->fullname,

                        'courseid' =>
                            (int)$existing->courseid,

                        'message' =>
                            'Already assigned.',

                    ];

                    continue;
                }


                // Older versions retained suspended
                // actual courses after unassignment.
                //
                // Require those remaining courses to
                // be safely deleted before creating
                // a new actual course.

                if ($existing) {

                    access::fail(

                        'A previously unassigned actual course '
                        . 'still exists. Delete it from Assigned '
                        . 'Instructors (Unassigned filter) before '
                        . 'assigning again.'
                    );
                }


                // Verify course creation permission.

                require_capability(

                    'moodle/course:create',

                    \context_coursecat::instance(
                        (int)$entry->categoryid
                    )
                );


                // Validate the catalogue overview.

                catalogue::overview(
                    $entry->overview
                );


                // Verify the reusable course image.

                if (!images::get($id)) {

                    access::fail(

                        'Missing course image for '
                        . $entry->fullname
                    );
                }


                // Add this entry to the list of
                // actual courses to be generated.

                $pending[] = [

                    'entry' => $entry,

                    'scope' => $scope,

                ];
            }


            // ======================================
            // CREATE NEW ACTUAL COURSES
            // ======================================

            if ($pending) {

                $transaction =
                    $DB->start_delegated_transaction();


                try {

                    foreach ($pending as $item) {

                        $entry = $item['entry'];

                        $scope = $item['scope'];


                        // Generate the course short name.

                        $shortname =
                            self::available_shortname(

                                $entry,

                                $user,

                                $scope
                            );


                        // Generate instructor-specific
                        // course summary.

                        $summary = self::summary(

                            $instructorname,

                            $entry->overview
                        );


                        // Create the actual LMS course
                        // using its native API.

                        $course = create_course(

                            (object)[

                                'category' =>
                                    (int)$entry->categoryid,

                                'fullname' =>
                                    $entry->fullname,

                                'shortname' =>
                                    $shortname,

                                'summary' =>
                                    $summary,

                                'summaryformat' =>
                                    FORMAT_HTML,

                                'format' =>
                                    'topics',

                                'numsections' =>
                                    5,

                                'newsitems' =>
                                    0,

                                'visible' =>
                                    1,

                                'startdate' =>
                                    time(),

                                'enddate' =>
                                    0,

                            ]
                        );


                        require_capability(

                            'moodle/course:visibility',

                            \context_course::instance(
                                $course->id
                            )
                        );


                        // ==================================
                        // PREPARE DEFAULT COURSE STRUCTURE
                        // ==================================
                        //
                        // Course Pre Requisite
                        // Unit 1
                        // Unit 2
                        // Unit 3
                        // Unit 4
                        // Unit 5
                        //
                        // Remove the default Announcements
                        // forum using the native LMS API.

                        lifecycle::prepare_course(
                            $course
                        );


                        // Copy the reusable course image.

                        images::copy_to_course(

                            (int)$entry->id,

                            (int)$course->id
                        );


                        // Enrol the selected instructor.

                        $ownership = self::enrol(

                            $course,

                            $userid,

                            $roleid
                        );


                        // ==================================
                        // REGISTER GENERATED COURSE
                        // ==================================

                        $record = (object)[

                            'catalogueid' =>
                                (int)$entry->id,

                            'userid' =>
                                $userid,

                            'courseid' =>
                                (int)$course->id,

                            'categoryid' =>
                                (int)$entry->categoryid,

                            'roleid' =>
                                $roleid,

                            'stafftype' =>
                                $type,

                            'fullname' =>
                                $entry->fullname,

                            'shortname' =>
                                $shortname,

                            'instructorname' =>
                                $instructorname,

                            'overview' =>
                                $entry->overview,

                            'active' =>
                                1,

                            'origin' =>
                                'generated',

                            'enrolid' =>
                                $ownership['enrolid'],

                            'userenrolid' =>
                                $ownership['userenrolid'],

                            'assignedby' =>
                                (int)$USER->id,

                            'timecreated' =>
                                time(),

                        ];


                        $assignmentid = $DB->insert_record(

                            catalogue::ASSIGNMENTS,

                            $record
                        );


                        // Mark the catalogue entry as
                        // having an assignment history.

                        $DB->set_field(

                            catalogue::TABLE,

                            'everassigned',

                            1,

                            ['id' => $entry->id]
                        );


                        // Record the assignment event.

                        lifecycle::record(

                            (int)$assignmentid,

                            'assigned'
                        );


                        // Prepare the API response.

                        $created[] = [

                            'catalogueid' =>
                                (int)$entry->id,

                            'userid' =>
                                $userid,

                            'type' =>
                                $type,

                            'courseid' =>
                                (int)$course->id,

                            'categoryid' =>
                                (int)$entry->categoryid,

                            'fullname' =>
                                $entry->fullname,

                            'shortname' =>
                                $shortname,

                            'instructorname' =>
                                $instructorname,

                            'overview' =>
                                $entry->overview,

                            'summary' =>
                                $summary,

                            'summaryformat' =>
                                'html',

                        ];
                    }


                    $transaction->allow_commit();

                } catch (\Throwable $error) {

                    $transaction->rollback(
                        $error
                    );
                }
            }


            // Return updated assigned course IDs.
            //
            // Includes both generated assignments
            // and synchronized native enrolments.

            return [

                'created' =>
                    $created,

                'reactivated' =>
                    $reactivated,

                'skipped' =>
                    $skipped,

                'assignedids' =>
                    catalogue::assigned_ids($userid),

                'coursecount' =>
                    staff::course_count($userid),

            ];

        } finally {

            $lock->release();
        }
    }
}