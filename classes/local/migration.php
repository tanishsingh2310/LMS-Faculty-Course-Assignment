<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Imports course catalogue metadata and existing
 * instructor relationships without modifying actual
 * LMS courses or enrolments.
 */
final class migration {

    private const MAX_SOURCES = 1000;


    private static function roles(): array {

        $roles = [];

        foreach (config::TYPES as $type) {

            $roles[$type] = [

                'system' => config::role($type),

                'course' => config::role($type, true)

            ];

        }

        return $roles;

    }


    private static function overview(
        \stdClass $course
    ): string {

        $text = (string)$course->summary;

        if ((int)$course->summaryformat !== FORMAT_PLAIN) {

            $text = preg_replace(
                '~<(script|style)\b[^>]*>.*?</\1\s*>~is',
                '',
                $text
            );

            $text = preg_replace(
                '~<br\b[^>]*>|</(?:p|div|li|h[1-6]|tr)\s*>~i',
                "\n",
                $text
            );

            $text = html_entity_decode(
                strip_tags($text),
                ENT_QUOTES | ENT_HTML5 | ENT_SUBSTITUTE,
                'UTF-8'
            );

        }


        $text = trim(str_replace(

            ["\r\n", "\r", "\xc2\xa0"],

            ["\n", "\n", ' '],

            $text

        ));


        if (preg_match(
            '/(?:^|\n)\s*Course Overview\s*:\s*(.*)$/isu',
            $text,
            $match
        )) {

            $text = trim($match[1]);

        } else {

            $text = trim(preg_replace(

                '/^\s*Course Instructor\s*:[^\n]*(?:\n|$)/iu',

                '',

                $text

            ));

        }


        try {

            return catalogue::overview($text);

        } catch (\moodle_exception $e) {

            return '';

        }

    }


    /**
     * Discover existing instructors.
     *
     * Eligibility is based on active course enrolment
     * and the configured System-level instructor roles.
     *
     * Direct Course-level roles are no longer mandatory.
     */
    private static function source(
        \stdClass $course,
        array $roles
    ): array {

        global $DB;

        $context = \context_course::instance(
            $course->id
        );


        require_capability(
            'moodle/course:update',
            $context
        );

        require_capability(
            'moodle/course:viewparticipants',
            $context
        );


        $system = \context_system::instance()->id;


        // Identify configured instructor roles
        // at System context.

        [$insql, $params] = $DB->get_in_or_equal(

            array_values(
                array_unique(
                    array_column($roles, 'system')
                )
            ),

            SQL_PARAMS_NAMED,

            'instructorrole'

        );


        $params['systemid'] = $system;

        $params['courseid'] = (int)$course->id;


        // Discover enrolled users holding the configured
        // System roles, regardless of direct Course roles.

        $roleassignments = $DB->get_records_sql(

            "SELECT ra.id, ra.roleid, ra.userid

               FROM {role_assignments} ra

              WHERE ra.contextid = :systemid

                AND ra.roleid $insql

                AND EXISTS (

                    SELECT 1

                      FROM {user_enrolments} ue

                      JOIN {enrol} e
                        ON e.id = ue.enrolid

                     WHERE ue.userid = ra.userid

                       AND e.courseid = :courseid

                )

           ORDER BY ra.id",

            $params

        );


        // Group qualifying System roles by user.

        $candidates = [];

        foreach ($roleassignments as $ra) {

            $candidates[
                (int)$ra->userid
            ][
                (int)$ra->roleid
            ] = true;

        }


        // Direct Course roles are used only to resolve
        // ambiguous instructor classifications and
        // detect explicit student participation.

        $direct = [];

        $students = [];


        $courseroleassignments = $DB->get_records_sql(

            "SELECT ra.id,
                    ra.userid,
                    ra.roleid,
                    r.shortname

               FROM {role_assignments} ra

               JOIN {role} r
                 ON r.id = ra.roleid

              WHERE ra.contextid = :contextid

           ORDER BY ra.id",

            [
                'contextid' => $context->id
            ]

        );


        foreach ($courseroleassignments as $ra) {

            $direct[
                (int)$ra->userid
            ][
                (int)$ra->roleid
            ] = true;


            if (in_array(

                $ra->shortname,

                ['student', 'students'],

                true

            )) {

                $students[(int)$ra->userid] = true;

            }

        }


        $instructors = [];

        $issues = [];

        $warnings = [];


        foreach ($candidates as $userid => $systemroles) {

            $user = $DB->get_record(

                'user',

                ['id' => $userid]

            );


            // Validate account and active enrolment
            // using the native LMS enrolment API.

            if (

                !$user

                || $user->deleted

                || $user->suspended

                || !$user->confirmed

                || isguestuser($user)

                || !is_enrolled(
                    $context,
                    $userid,
                    '',
                    true
                )

            ) {

                continue;

            }


            $types = [];

            $matches = [];


            foreach ($roles as $type => $mapping) {

                if (isset(
                    $systemroles[$mapping['system']]
                )) {

                    $types[$type] = $mapping['course'];


                    if (isset(

                        $direct[
                            $userid
                        ][
                            $mapping['course']
                        ]

                    )) {

                        $matches[$type] =
                            $mapping['course'];

                    }

                }

            }


            $name = staff::name($user);


            // Do not classify an explicitly enrolled
            // student as an instructor unless there is
            // also a matching direct instructor role.

            if (
                isset($students[$userid])
                && !$matches
            ) {

                $warnings[] =
                    $course->shortname
                    . ': '
                    . $name
                    . ' has a direct student role; excluded '
                    . 'from instructor registration.';

                continue;

            }


            // Resolve multiple System roles using a
            // unique matching direct instructor role.

            if (count($matches) === 1) {

                $types = $matches;

            }


            if (count($types) !== 1) {

                $issues[] =
                    $course->shortname
                    . ': '
                    . $name
                    . ' has ambiguous configured instructor roles. '
                    . 'Administrator review required.';

                continue;

            }


            $type = array_key_first($types);

            $full = fullname($user);


            if (

                $full === ''

                || \core_text::strlen($full) > 255

            ) {

                $issues[] =
                    $course->shortname
                    . ': instructor full name cannot be stored.';

                continue;

            }


            $instructors[] = [

                'userid' => $userid,

                'name' => $name,

                'fullname' => $full,

                'type' => $type,

                'roleid' => (int)$types[$type]

            ];

        }


        // Stable ordering for consistent migration
        // previews and source fingerprints.

        usort(

            $instructors,

            static fn($a, $b) =>
                $a['userid'] <=> $b['userid']

        );


        // Discover available source course images.

        $images = [];


        foreach (

            get_file_storage()->get_area_files(

                $context->id,

                'course',

                'overviewfiles',

                0,

                'id ASC',

                false

            ) as $file

        ) {

            if (

                $file->is_external_file()

                || !in_array(

                    $file->get_mimetype(),

                    ['image/png', 'image/jpeg'],

                    true

                )

                || $file->get_filesize() < 1

                || $file->get_filesize() > config::MAX_IMAGE

            ) {

                continue;

            }


            $images[] = [

                'id' => (int)$file->get_id(),

                'name' => $file->get_filename(),

                'mime' => $file->get_mimetype(),

                'hash' => $file->get_contenthash(),

                'contextid' => (int)$context->id

            ];

        }


        return [

            'id' => (int)$course->id,

            'fullname' => $course->fullname,

            'shortname' => $course->shortname,

            'overview' => self::overview($course),

            'summaryhash' => hash(
                'sha256',
                (string)$course->summary
            ),

            'url' => (

                new \moodle_url(

                    '/course/view.php',

                    ['id' => $course->id]

                )

            )->out(false),

            'instructors' => $instructors,

            'images' => $images,

            'issues' => $issues,

            'warnings' => $warnings

        ];

    }


    /**
     * Group existing courses and determine which
     * instructor relationships need registration.
     */
    private static function group(
        array $courses,
        array $roles
    ): array {

        global $DB;


        $first = reset($courses);

        $categoryid = (int)$first->category;

        $fullname = trim($first->fullname);

        $key = catalogue::namekey($fullname);


        $existing = $DB->get_record(

            catalogue::TABLE,

            [

                'categoryid' => $categoryid,

                'namekey' => $key

            ]

        );


        $catalogueid =
            $existing ? (int)$existing->id : 0;


        $sources = [];

        $issues = [];

        $warnings = [];

        $images = [];

        $overviews = [];

        $seen = [];

        $new = 0;

        $linked = 0;


        try {

            catalogue::fullname($fullname);

        } catch (\moodle_exception $e) {

            $issues[] =
                'The source course name is not valid '
                . 'for a course catalogue entry.';

        }


        foreach ($courses as $course) {

            $source = self::source(
                $course,
                $roles
            );


            $issues = array_merge(

                $issues,

                $source['issues']

            );


            $warnings = array_merge(

                $warnings,

                $source['warnings']

            );


            if (!$source['instructors']) {

                $warnings[] =
                    $source['shortname']
                    . ': no eligible configured instructor found.';

            }


            if (
                trim($course->fullname)
                !== $fullname
            ) {

                $warnings[] =
                    'Some source names differ in capitalization '
                    . 'or spelling normalization.';

            }


            // Do not move a previously registered
            // actual course into another catalogue entry.

            foreach (

                $DB->get_records(

                    catalogue::ASSIGNMENTS,

                    ['courseid' => $course->id],

                    'id ASC'

                ) as $prior

            ) {

                if (
                    (int)$prior->catalogueid
                    !== $catalogueid
                ) {

                    $issues[] =
                        $source['shortname']
                        . ': already linked to a different '
                        . 'course catalogue entry.';

                } else if (

                    $prior->active

                    && !in_array(

                        (int)$prior->userid,

                        array_column(
                            $source['instructors'],
                            'userid'
                        ),

                        true

                    )

                ) {

                    $issues[] =
                        $source['shortname']
                        . ': an active registered instructor '
                        . 'no longer matches the source roles '
                        . 'or enrolment. Administrator review required.';

                }

            }


            foreach (
                $source['instructors']
                as &$instructor
            ) {

                $uid = $instructor['userid'];


                if (

                    isset($seen[$uid])

                    && $seen[$uid] !== $source['id']

                ) {

                    $issues[] =
                        $instructor['name']
                        . ': teaches more than one actual '
                        . 'course in this group. Resolve before import.';

                }


                $seen[$uid] = $source['id'];


                $prior = $catalogueid

                    ? $DB->get_record(

                        catalogue::ASSIGNMENTS,

                        [

                            'catalogueid' => $catalogueid,

                            'userid' => $uid

                        ]

                    )

                    : false;


                // Ignore stale relationships whose
                // actual LMS course was deleted.

                if (

                    $prior

                    && $DB->record_exists(

                        'course',

                        ['id' => $prior->courseid]

                    )

                ) {

                    if (

                        (int)$prior->courseid
                            !== $source['id']

                        || !$prior->active

                        || (int)$prior->roleid
                            !== $instructor['roleid']

                        || $prior->stafftype
                            !== $instructor['type']

                    ) {

                        $issues[] =
                            $instructor['name']
                            . ': conflicts with a previous '
                            . 'assignment. Resolve before import.';


                        $instructor['status'] =
                            'Conflict';

                    } else {

                        // Preserve existing relationships.

                        $instructor['status'] =
                            'Already linked';

                        $linked++;

                    }

                } else {

                    // Register only missing relationships.

                    $instructor['status'] =
                        'New link';

                    $new++;

                }

            }

            unset($instructor);


            if ($source['overview'] !== '') {

                $overviews[
                    $source['overview']
                ] = true;

            }


            foreach (
                $source['images']
                as $image
            ) {

                $images[] = $image + [

                    'course' => $source['shortname']

                ];

            }


            $sources[] = $source;

        }


        $issues = array_values(
            array_unique($issues)
        );

        $warnings = array_values(
            array_unique($warnings)
        );


        $overview = count($overviews) === 1

            ? (string)array_key_first($overviews)

            : '';


        $missingoverview = count(

            array_filter(

                $sources,

                static fn($s) =>
                    $s['overview'] === ''

            )

        ) > 0;


        $imageid =

            $images

            && count(

                array_unique(
                    array_column($images, 'hash')
                )

            ) === 1

                ? $images[0]['id']

                : 0;


        if (
            !$existing
            && count($overviews) > 1
        ) {

            $warnings[] =
                'Different course descriptions: '
                . 'select or enter the correct overview.';

        }


        if (!$existing && $missingoverview) {

            $warnings[] =
                'At least one source has no usable overview.';

        }


        if (!$existing && !$imageid) {

            $warnings[] =
                'Choose an existing course image or upload a PNG.';

        }


        $status = $issues

            ? 'blocked'

            : (

                $existing && !$new

                    ? 'existing'

                    : (

                        !$existing

                        && (
                            !$overview
                            || !$imageid
                            || $missingoverview
                        )

                        || $warnings

                            ? 'review'

                            : 'ready'

                    )

            );


        $scope = academic::scope(
            $categoryid
        );


        $data = [

            'id' => $categoryid . ':' . $key,

            'categoryid' => $categoryid,

            'categorypath' => $scope['categorypath'],

            'fullname' => $fullname,

            'catalogueid' => $catalogueid,

            'archived' =>
                $existing && !$existing->active,

            'sourcecount' => count($sources),

            'newlinks' => $new,

            'linked' => $linked,

            'status' => $status,

            'overview' =>
                $existing
                    ? $existing->overview
                    : $overview,

            'imageid' => $imageid,

            'images' => $images,

            'sources' => $sources,

            'issues' => $issues,

            'warnings' => $warnings

        ];


        // Reject outdated previews when the actual
        // course, enrolment or instructor data changes.

        $data['fingerprint'] = hash(

            'sha256',

            json_encode(

                $data,

                JSON_THROW_ON_ERROR
                | JSON_INVALID_UTF8_SUBSTITUTE

            )

        );


        return $data;

    }


    /**
     * Load the required native LMS libraries.
     */
    private static function load(): void {

        global $CFG;

        require_once(
            $CFG->libdir . '/filelib.php'
        );

        require_once(
            $CFG->libdir . '/enrollib.php'
        );

    }


    /**
     * Scan existing courses without modifying
     * catalogue records or actual LMS courses.
     */
    public static function preview(

        int $yearid,

        int $semesterid,

        int $categoryid = 0

    ): array {

        global $DB;

        self::load();


        academic::require_scope(

            $yearid,

            $semesterid

        );


        if ($categoryid) {

            academic::require_category(

                $categoryid,

                $yearid,

                $semesterid

            );

        }


        $roles = self::roles();


        $categories = academic::descendants(

            $categoryid ?: $semesterid

        );


        [$sql, $params] = $DB->get_in_or_equal(

            array_keys($categories),

            SQL_PARAMS_NAMED,

            'migrationcat'

        );


        $params['siteid'] = SITEID;


        $courses = $DB->get_records_select(

            'course',

            "category $sql AND id <> :siteid",

            $params,

            'id ASC',

            'id,category,fullname,shortname,summary,summaryformat',

            0,

            self::MAX_SOURCES + 1

        );


        if (
            count($courses) > self::MAX_SOURCES
        ) {

            access::fail(

                'More than 1,000 source courses. '
                . 'Select a narrower category and scan again.'

            );

        }


        $groups = [];


        foreach ($courses as $course) {

            $groups[

                $course->category

                . ':'

                . catalogue::namekey(
                    $course->fullname
                )

            ][] = $course;

        }


        $rows = [];


        foreach ($groups as $group) {

            $rows[] = self::group(

                $group,

                $roles

            );

        }


        return [

            'groups' => $rows,

            'sourcecount' => count($courses)

        ];

    }


    /**
     * Validate and prepare an existing source image.
     */
    private static function image_path(

        array $group,

        int $imageid,

        ?string $upload

    ): string {

        if ($upload !== null) {

            images::validate_png($upload);

            return $upload;

        }


        $available = array_column(

            $group['images'],

            null,

            'id'

        );


        if (!isset($available[$imageid])) {

            access::fail(

                'Select an available source image or upload a PNG.'

            );

        }


        $file = get_file_storage()->get_file_by_id(
            $imageid
        );


        if (

            !$file

            || $file->is_external_file()

            || (int)$file->get_contextid()
                !== $available[$imageid]['contextid']

            || $file->get_component() !== 'course'

            || $file->get_filearea() !== 'overviewfiles'

            || (int)$file->get_itemid() !== 0

            || $file->get_contenthash()
                !== $available[$imageid]['hash']

            || $file->get_filesize() > config::MAX_IMAGE

        ) {

            access::fail(

                'The source image changed. Scan again.'

            );

        }


        $directory = make_request_directory();


        $path = tempnam(

            $directory,

            'fmimport_'

        );


        if (

            $path === false

            || !$file->copy_content_to($path)

        ) {

            access::fail(

                'Unable to copy the source image.'

            );

        }


        // Convert eligible JPEG images into PNG.

        if (
            $file->get_mimetype() === 'image/jpeg'
        ) {

            $info = @getimagesize($path);


            if (

                !$info

                || $info[2] !== IMAGETYPE_JPEG

                || $info[0] < 1

                || $info[1] < 1

                || $info[0] > 8192

                || $info[1] > 8192

                || $info[0] * $info[1]
                    > config::MAX_PIXELS

                || !function_exists(
                    'imagecreatefromjpeg'
                )

            ) {

                access::fail(

                    'Source JPEG cannot be converted safely. '
                    . 'Upload a PNG instead.'

                );

            }


            $bitmap = @imagecreatefromjpeg($path);


            $png = tempnam(

                $directory,

                'fmpng_'

            );


            if (

                !$bitmap

                || $png === false

                || !@imagepng($bitmap, $png)

            ) {

                access::fail(

                    'JPEG conversion failed. '
                    . 'Upload a PNG instead.'

                );

            }


            unset($bitmap);

            $path = $png;

        }


        images::validate_png($path);

        return $path;

    }


    /**
     * Register selected existing course relationships.
     *
     * Existing catalogue entries and imported
     * relationships are preserved.
     */
    public static function run(

        int $yearid,

        int $semesterid,

        int $categoryid,

        string $key,

        string $fingerprint,

        string $overview,

        int $imageid,

        ?string $upload,

        bool $reviewed

    ): array {

        global $DB, $USER;

        self::load();


        if (

            !$reviewed

            || !preg_match(
                '/^[0-9a-f]{64}$/D',
                $key
            )

        ) {

            access::fail(

                'Review and approve the source group first.'

            );

        }


        academic::require_category(

            $categoryid,

            $yearid,

            $semesterid

        );


        $lock = access::lock();


        try {

            // Preserve historical academic-year restrictions.

            if (

                !academic::scope(
                    $categoryid
                )['cataloguewritable']

                && !is_siteadmin()

            ) {

                access::fail(

                    'Only a LearningPlex site administrator '
                    . 'may register existing relationships '
                    . 'in a locked year.'

                );

            }


            $courses = [];


            foreach (

                $DB->get_records(

                    'course',

                    ['category' => $categoryid],

                    'id ASC',

                    'id,category,fullname,shortname,summary,summaryformat'

                ) as $course

            ) {

                if (

                    (int)$course->id !== SITEID

                    && catalogue::namekey(
                        $course->fullname
                    ) === $key

                ) {

                    $courses[] = $course;

                }

            }


            if (!$courses) {

                access::fail(

                    'No source courses remain. Scan again.'

                );

            }


            // Retain the newer lifecycle cleanup behaviour.
            // The compatibility check also permits use with
            // the earlier lifecycle implementation.

            if (method_exists(

                lifecycle::class,

                'prune_missing'

            )) {

                lifecycle::prune_missing();

            }


            // Recalculate the current source group.

            $group = self::group(

                $courses,

                self::roles()

            );


            if ($group['status'] === 'existing') {

                return [

                    'status' => 'existing',

                    'created' => 0,

                    'linked' => 0,

                    'catalogueid' => $group['catalogueid']

                ];

            }


            if ($group['issues']) {

                access::fail(

                    'This group contains conflicting '
                    . 'instructor relationships. '
                    . 'Resolve them and scan again.'

                );

            }


            if (!hash_equals(

                $group['fingerprint'],

                $fingerprint

            )) {

                access::fail(

                    'Source data changed after review. '
                    . 'Scan again before importing.'

                );

            }


            $catalogueid = $group['catalogueid'];

            $created = 0;

            $linked = 0;


            // Overview and image are required only when
            // a new catalogue entry must be created.

            if (!$catalogueid) {

                $overview = catalogue::overview(
                    $overview
                );

                $image = self::image_path(

                    $group,

                    $imageid,

                    $upload

                );

            }


            $transaction =
                $DB->start_delegated_transaction();


            try {

                // Create catalogue entry if it does
                // not already exist.

                if (!$catalogueid) {

                    $catalogueid = (int)$DB->insert_record(

                        catalogue::TABLE,

                        (object)[

                            'categoryid' => $categoryid,

                            'fullname' => catalogue::fullname(
                                $group['fullname']
                            ),

                            'overview' => $overview,

                            'namekey' => $key,

                            'active' => 1,

                            'everassigned' => 0,

                            'createdby' => (int)$USER->id,

                            'timecreated' => time(),

                            'timemodified' => time()

                        ]

                    );


                    images::save(

                        $catalogueid,

                        $image

                    );


                    $created = 1;

                }


                // Register only new instructor links.
                // Existing registered relationships
                // are never duplicated or overwritten.

                foreach (
                    $group['sources']
                    as $source
                ) {

                    foreach (
                        $source['instructors']
                        as $instructor
                    ) {

                        if (
                            $instructor['status']
                            !== 'New link'
                        ) {

                            continue;

                        }


                        $id = (int)$DB->insert_record(

                            catalogue::ASSIGNMENTS,

                            (object)[

                                'catalogueid' => $catalogueid,

                                'userid' => $instructor['userid'],

                                'courseid' => $source['id'],

                                'categoryid' => $categoryid,

                                'roleid' => $instructor['roleid'],

                                'stafftype' => $instructor['type'],

                                'fullname' => $source['fullname'],

                                'shortname' => $source['shortname'],

                                'instructorname' => $instructor['fullname'],

                                'overview' => $source['overview'],

                                'active' => 1,

                                'origin' => 'imported',

                                'enrolid' => 0,

                                'userenrolid' => 0,

                                'assignedby' => (int)$USER->id,

                                'timecreated' => time()

                            ]

                        );


                        lifecycle::record(

                            $id,

                            'imported'

                        );


                        $linked++;

                    }

                }


                if ($linked) {

                    $DB->set_field(

                        catalogue::TABLE,

                        'everassigned',

                        1,

                        ['id' => $catalogueid]

                    );

                }


                $transaction->allow_commit();

            } catch (\Throwable $e) {

                $transaction->rollback($e);

            }


            return [

                'status' => 'imported',

                'created' => $created,

                'linked' => $linked,

                'catalogueid' => $catalogueid

            ];

        } finally {

            $lock->release();

        }

    }

}