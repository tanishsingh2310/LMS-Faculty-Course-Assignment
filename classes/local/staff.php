<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class staff {

    public const PAGE_SIZE = 20;

    public static function name(\stdClass $user): string {

        $first = preg_split(
            '/\s+/u',
            trim((string) $user->firstname),
            -1,
            PREG_SPLIT_NO_EMPTY
        );

        $last = preg_split(
            '/\s+/u',
            trim((string) $user->lastname),
            -1,
            PREG_SPLIT_NO_EMPTY
        );

        $name = trim(
            ($first[0] ?? '')
            . ' '
            . ($last ? $last[count($last) - 1] : '')
        );

        return $name !== ''
            ? $name
            : trim($user->firstname . ' ' . $user->lastname);
    }

    private static function conditions(int $roleid): array {

        global $CFG;

        return [
            "u.deleted = 0
             AND u.suspended = 0
             AND u.confirmed = 1
             AND u.id <> :guestid
             AND EXISTS (
                 SELECT 1
                   FROM {role_assignments} ra
                  WHERE ra.userid = u.id
                    AND ra.roleid = :roleid
                    AND ra.contextid = :contextid
             )",

            [
                'guestid' => (int) ($CFG->siteguest ?? 0),
                'roleid' => $roleid,
                'contextid' => \context_system::instance()->id,
            ],
        ];
    }

    public static function count(string $type): ?int {

        global $DB;

        $role = config::role($type, false, false);

        if (!$role) {
            return null;
        }

        [$where, $params] = self::conditions($role);

        return (int) $DB->count_records_sql(
            "SELECT COUNT(u.id)
               FROM {user} u
              WHERE $where",
            $params
        );
    }

    public static function course_count(int $userid): int {

        global $CFG, $DB;

        require_once($CFG->libdir . '/enrollib.php');

        $plugins = array_keys(enrol_get_plugins(true));

        if (!$plugins) {
            return 0;
        }

        [$insql, $params] = $DB->get_in_or_equal(
            $plugins,
            SQL_PARAMS_NAMED,
            'plugin'
        );

        $now = time();

        $params += [
            'userid' => $userid,
            'userstatus' => ENROL_USER_ACTIVE,
            'instance' => ENROL_INSTANCE_ENABLED,
            'starttime' => $now,
            'endtime' => $now,
            'siteid' => SITEID,
        ];

        return (int) $DB->count_records_sql(
            "SELECT COUNT(DISTINCT e.courseid)
               FROM {user_enrolments} ue
               JOIN {enrol} e ON e.id = ue.enrolid
               JOIN {course} c ON c.id = e.courseid
              WHERE ue.userid = :userid
                AND ue.status = :userstatus
                AND e.status = :instance
                AND e.enrol $insql
                AND ue.timestart <= :starttime
                AND (ue.timeend = 0 OR ue.timeend > :endtime)
                AND c.id <> :siteid",
            $params
        );
    }

    public static function format(
        \stdClass $user,
        string $type
    ): array {

        return [
            'id' => (int) $user->id,
            'type' => $type,
            'name' => self::name($user),
            'fullname' => fullname($user),
            'designation' => (string) $user->idnumber,
            'department' => (string) $user->department,
            'school' => (string) $user->institution,
            'email' => (string) $user->email,
            'coursecount' => self::course_count((int) $user->id),
        ];
    }

    public static function require_user(
        string $type,
        int $userid
    ): \stdClass {

        global $DB;

        $roleid = config::role($type);

        [$where, $params] = self::conditions($roleid);

        $params['userid'] = $userid;

        $user = $DB->get_record_sql(
            "SELECT u.*
               FROM {user} u
              WHERE u.id = :userid
                AND $where",
            $params
        );

        if (!$user || isguestuser($user)) {
            access::fail(
                'The staff member is unavailable or has an incorrect system role.'
            );
        }

        return $user;
    }

    public static function details(
        string $type,
        int $userid
    ): array {

        return self::format(
            self::require_user($type, $userid),
            $type
        );
    }

    public static function listing(
        string $type,
        string $search,
        int $page
    ): array {

        global $DB;

        $roleid = config::role($type);

        [$where, $params] = self::conditions($roleid);

        $search = \core_text::strtolower(trim($search));

        $offset = max(0, $page) * self::PAGE_SIZE;

        $total = 0;
        $selected = [];

        $records = $DB->get_recordset_sql(
            "SELECT u.*
               FROM {user} u
              WHERE $where
           ORDER BY u.firstname ASC, u.lastname ASC, u.id ASC",
            $params
        );

        try {

            foreach ($records as $user) {

                if (isguestuser($user)) {
                    continue;
                }

                $haystack = \core_text::strtolower(
                    implode(' ', [
                        self::name($user),
                        $user->idnumber,
                        $user->department,
                        $user->institution,
                    ])
                );

                if ($search !== '' && !str_contains($haystack, $search)) {
                    continue;
                }

                if (
                    $total >= $offset
                    && count($selected) < self::PAGE_SIZE
                ) {
                    $selected[] = $user;
                }

                $total++;
            }

        } finally {
            $records->close();
        }

        return [
            'rows' => array_map(
                static fn($user) => self::format($user, $type),
                $selected
            ),
            'total' => $total,
            'pagesize' => self::PAGE_SIZE,
        ];
    }
}