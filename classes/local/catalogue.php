<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class catalogue {

    public const TABLE = 'local_fm_catalogue';

    public const ASSIGNMENTS = 'local_fm_assignment';

    public static function fullname(string $value): string {

        $value = trim($value);

        if (
            $value === ''
            || \core_text::strlen($value) > 254
            || preg_match('/[\x00-\x1F\x7F]/u', $value)
        ) {
            access::fail(
                'Course full name must contain 1–254 valid characters.'
            );
        }

        return $value;
    }

    public static function overview(string $value): string {

        $value = trim(str_replace(
            ["\r\n", "\r"],
            "\n",
            $value
        ));

        if ($value === '') {
            access::fail('Enter the course overview.');
        }

        // Match JavaScript's UTF-16 character count.
        $length = strlen(
            mb_convert_encoding($value, 'UTF-16LE', 'UTF-8')
        ) / 2;

        if ($length > config::MAX_OVERVIEW) {
            access::fail(
                'Course overview must not exceed 10,000 characters.'
            );
        }

        if (preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', $value)) {
            access::fail('Course overview contains invalid characters.');
        }

        return $value;
    }

    public static function normalize(string $value): string {

        $normalized = \Normalizer::normalize(
            $value,
            \Normalizer::FORM_C
        );

        return $normalized === false ? $value : $normalized;
    }

    public static function namekey(string $fullname): string {

        return hash(
            'sha256',
            self::normalize(
                \core_text::strtolower(trim($fullname))
            )
        );
    }

    public static function require_course(int $id): \stdClass {

        global $DB;

        $course = $DB->get_record(self::TABLE, ['id' => $id]);

        if (!$course) {
            access::fail('Course catalogue entry not found.');
        }

        return $course;
    }

    public static function duplicate(
        int $categoryid,
        string $fullname,
        int $excludeid = 0
    ): bool {

        global $DB;

        return $DB->record_exists_select(
            self::TABLE,
            'categoryid = :categoryid
             AND namekey = :namekey
             AND id <> :excludeid',
            [
                'categoryid' => $categoryid,
                'namekey' => self::namekey($fullname),
                'excludeid' => $excludeid,
            ]
        );
    }

    public static function count_active(): int {

        global $DB;

        return (int) $DB->count_records(
            self::TABLE,
            ['active' => 1]
        );
    }

    public static function format(
        \stdClass $course,
        string $publicslug,
        ?int $count = null
    ): array {

        global $DB;

        $scope = academic::scope((int) $course->categoryid);

        $count ??= (int)$DB->count_records_sql(
            "SELECT COUNT(a.id) FROM {local_fm_assignment} a JOIN {course} c ON c.id = a.courseid
              WHERE a.catalogueid = :id AND a.active = 1", ['id' => $course->id]);

        return [
            'id' => (int) $course->id,
            'categoryid' => (int) $course->categoryid,
            'fullname' => $course->fullname,
            'overview' => $course->overview,
            'active' => (bool) $course->active,
            'imageurl' => images::url($course, $publicslug),
            'assignmentcount' => $count,
            'candelete' => $scope['cataloguewritable'] && $count === 0,
            'timecreated' => (int) $course->timecreated,
            'timemodified' => (int) $course->timemodified,
        ] + $scope;
    }

    public static function details(
        int $id,
        string $publicslug
    ): array {

        return self::format(
            self::require_course($id),
            $publicslug
        );
    }

    private static function node(
        \stdClass $category,
        array $grouped
    ): array {

        $children = [];

        foreach (academic::children((int) $category->id) as $child) {
            $children[] = self::node($child, $grouped);
        }

        return [
            'id' => (int) $category->id,
            'name' => $category->name,
            'courses' => $grouped[(int) $category->id] ?? [],
            'children' => $children,
        ];
    }

    public static function tree(
        int $yearid,
        int $semesterid,
        bool $includearchived,
        string $publicslug
    ): array {

        global $DB;

        academic::require_scope($yearid, $semesterid);

        $categories = academic::descendants($semesterid);

        [$insql, $params] = $DB->get_in_or_equal(
            array_keys($categories),
            SQL_PARAMS_NAMED,
            'category'
        );

        $where = "categoryid $insql";

        if (!$includearchived) {
            $where .= ' AND active = :active';
            $params['active'] = 1;
        }

        $courses = $DB->get_records_select(
            self::TABLE,
            $where,
            $params,
            'fullname ASC, id ASC'
        );

        $counts = [];

        if ($courses) {

            [$countsql, $countparams] = $DB->get_in_or_equal(
                array_keys($courses),
                SQL_PARAMS_NAMED,
                'catalogue'
            );

            $counts = $DB->get_records_sql_menu(
                "SELECT a.catalogueid, COUNT(a.id)
                   FROM {local_fm_assignment} a JOIN {course} c ON c.id = a.courseid
                  WHERE a.catalogueid $countsql AND a.active = 1
               GROUP BY a.catalogueid",
                $countparams
            );
        }

        $grouped = [];

        foreach ($courses as $course) {

            $grouped[(int) $course->categoryid][] = self::format(
                $course,
                $publicslug,
                (int) ($counts[$course->id] ?? 0)
            );
        }

        $root = self::node(
            academic::category($semesterid),
            $grouped
        );

        return [
            'nodes' => $root['courses']
                ? [$root]
                : $root['children'],
        ];
    }

    public static function save(
        int $id,
        int $yearid,
        int $semesterid,
        int $categoryid,
        string $fullname,
        string $overview,
        ?string $imagepath,
        string $publicslug
    ): array {

        global $DB, $USER;

        $fullname = self::fullname($fullname);

        $overview = self::overview($overview);

        academic::require_category(
            $categoryid,
            $yearid,
            $semesterid
        );

        if ($imagepath !== null) {
            images::validate_png($imagepath);
        }

        $lock = access::lock();

        try {

            $existing = $id > 0
                ? self::require_course($id)
                : null;
            rollover::require_catalogue($categoryid);
            if ($existing) {
                rollover::require_catalogue((int)$existing->categoryid);
                if (academic::scope((int)$existing->categoryid)['yearid'] !== $yearid) {
                    access::fail('Course catalogue entries cannot be moved between academic years.');
                }
            }

            if (self::duplicate($categoryid, $fullname, $id)) {

                access::fail(
                    'A course catalogue entry with this name already exists '
                    . 'in the selected category. Check archived courses.'
                );
            }

            if ($imagepath === null && (!$existing || !images::get($id))) {
                access::fail('A PNG course image is required.');
            }

            $now = time();

            $record = (object) [
                'categoryid' => $categoryid,
                'fullname' => $fullname,
                'overview' => $overview,
                'namekey' => self::namekey($fullname),
                'active' => $existing ? (int) $existing->active : 1,
                'createdby' => $existing
                    ? (int) $existing->createdby
                    : (int) $USER->id,
                'timecreated' => $existing
                    ? (int) $existing->timecreated
                    : $now,
                'timemodified' => $now,
            ];

            $transaction = $DB->start_delegated_transaction();

            try {

                if ($existing) {

                    $record->id = $id;

                    $DB->update_record(self::TABLE, $record);

                } else {

                    $record->id = $DB->insert_record(
                        self::TABLE,
                        $record
                    );
                }

                if ($imagepath !== null) {

                    images::save(
                        (int) $record->id,
                        $imagepath
                    );
                }

                $transaction->allow_commit();

            } catch (\Throwable $error) {
                $transaction->rollback($error);
            }

            return [
                'course' => self::details(
                    (int) $record->id,
                    $publicslug
                ),
            ];

        } finally {
            $lock->release();
        }
    }

    public static function set_active(
        int $id,
        bool $active,
        string $publicslug
    ): array {

        global $DB;

        $lock = access::lock();

        try {

            $course = self::require_course($id);
            rollover::require_catalogue((int)$course->categoryid);

            $course->active = $active ? 1 : 0;

            $course->timemodified = time();

            $DB->update_record(self::TABLE, $course);

            return [
                'course' => self::details($id, $publicslug),
            ];

        } finally {
            $lock->release();
        }
    }

    public static function delete(int $id): array {
        global $DB, $CFG;
        require_once($CFG->libdir . '/filelib.php');
        $lock = access::lock();
        try {
            $course = self::require_course($id);
            rollover::require_catalogue((int)$course->categoryid);
            lifecycle::prune_missing($id);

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

            $transaction = $DB->start_delegated_transaction();
            try {
                get_file_storage()->delete_area_files(\context_system::instance()->id,
                    config::COMPONENT, images::AREA, $id);
                $DB->delete_records(self::TABLE, ['id' => $id]);
                $transaction->allow_commit();
            } catch (\Throwable $error) {
                $transaction->rollback($error);
            }
            return ['id' => $id, 'deleted' => true];
        } finally {
            $lock->release();
        }
    }

    public static function assigned_ids(int $userid): array {

        global $DB;

        return array_map('intval', $DB->get_fieldset_sql(
            "SELECT a.catalogueid
               FROM {local_fm_assignment} a
               JOIN {course} c ON c.id = a.courseid
              WHERE a.userid = :userid AND a.active = 1",
            ['userid' => $userid]
        ));
    }

    public static function assignment_tree(
        string $type,
        int $userid,
        int $yearid,
        int $semesterid,
        string $publicslug
    ): array {

        staff::require_user($type, $userid);

        return self::tree(
            $yearid,
            $semesterid,
            false,
            $publicslug
        ) + [
            'assignedids' => self::assigned_ids($userid),
        ];
    }

    public static function instructors(
        int $id,
        string $publicslug
    ): array {

        global $DB;

        $course = self::details($id, $publicslug);

        $records = $DB->get_records_sql(
            "SELECT a.*,
                    u.id AS existinguserid,
                    u.firstname,
                    u.lastname,
                    u.idnumber,
                    u.department,
                    u.institution,
                    u.email,
                    u.deleted,
                    c.id AS existingcourseid
               FROM {local_fm_assignment} a
          LEFT JOIN {user} u ON u.id = a.userid
               JOIN {course} c ON c.id = a.courseid
              WHERE a.catalogueid = :catalogueid
           ORDER BY a.timecreated ASC, a.id ASC",
            ['catalogueid' => $id]
        );

        $rows = [];

        foreach ($records as $record) {

            $available = $record->existinguserid
                && !(int) $record->deleted;

            $courseurl = '';

            if ($record->existingcourseid) {

                $context = \context_course::instance(
                    (int) $record->courseid,
                    IGNORE_MISSING
                );

                if (
                    $context
                    && (
                        has_capability('moodle/course:view', $context)
                        || is_enrolled($context, null, '', true)
                    )
                ) {

                    $courseurl = (new \moodle_url(
                        '/course/view.php',
                        ['id' => $record->courseid]
                    ))->out(false);
                }
            }

            $rows[] = [
                'assignmentid' => (int) $record->id,
                'origin' => $record->origin,
                'assignmentstatus' => $record->active ? 'active' : 'unassigned',
                'canunassign' => $course['assignmentwritable'] && $available && lifecycle::can_unassign($record),
                'history' => lifecycle::history((int) $record->id),
                'catalogueid' => (int) $record->catalogueid,
                'userid' => (int) $record->userid,
                'type' => $record->stafftype,
                'name' => $available
                    ? staff::name($record)
                    : 'Unavailable user',
                'designation' => $available
                    ? $record->idnumber : '',
                'department' => $available
                    ? $record->department : '',
                'school' => $available
                    ? $record->institution : '',
                'email' => $available ? $record->email : '',
                'courseid' => (int) $record->courseid,
                'courseexists' => (bool) $record->existingcourseid,
                'courseurl' => $courseurl,
                'fullname' => $record->fullname,
                'shortname' => $record->shortname,
                'instructorname' => $record->instructorname,
                'overview' => $record->overview,
                'timecreated' => (int) $record->timecreated,
            ];
        }

        return [
            'course' => $course,
            'rows' => $rows,
        ];
    }
}
