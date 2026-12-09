<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class staff_listing {

    private const PAGE_SIZES = [
        10, 20, 50, 100,
    ];

    private const SORT_FIELDS = [
        'name',
        'designation',
        'department',
        'school',
        'coursecount',
    ];

    private static function text(
        array $params,
        string $key,
        string $default,
        int $maxlength
    ): string {

        $value = $params[$key] ?? $default;

        if (
            !is_string($value)
            || \core_text::strlen($value) > $maxlength
        ) {
            access::fail(
                'Invalid filter parameter: ' . $key
            );
        }

        return trim($value);
    }

    private static function compare_text(
        string $a,
        string $b
    ): int {

        return strnatcmp(
            \core_text::strtolower($a),
            \core_text::strtolower($b)
        );
    }

    private static function unique_values(array $values): array {

        $values = array_values(
            array_unique(
                array_filter(
                    $values,
                    static fn($value) => $value !== ''
                )
            )
        );

        usort(
            $values,
            [self::class, 'compare_text']
        );

        return $values;
    }

    /**
     * Search, filter and sort the eligible staff
     * before returning a single page.
     */
    public static function run(array $params): array {

        global $DB, $CFG;

        require_once($CFG->libdir . '/enrollib.php');

        $type = self::text(
            $params,
            'type',
            '',
            20
        );

        $roleid = config::role($type);

        $search = \core_text::strtolower(
            self::text($params, 'search', '', 200)
        );

        $department = self::text(
            $params,
            'department',
            '',
            255
        );

        $school = self::text(
            $params,
            'school',
            '',
            255
        );

        $status = self::text(
            $params,
            'coursestatus',
            'all',
            20
        );

        $sort = self::text(
            $params,
            'sort',
            'name',
            30
        );

        $direction = self::text(
            $params,
            'direction',
            'asc',
            4
        );

        $pagesize = $params['pagesize'] ?? 20;

        $page = $params['page'] ?? 0;


        // Validate requested options.

        if (!in_array(
            $status,
            ['all', 'with', 'without'],
            true
        )) {
            access::fail('Invalid course status filter.');
        }

        if (!in_array(
            $sort,
            self::SORT_FIELDS,
            true
        )) {
            access::fail('Invalid sorting field.');
        }

        if (!in_array(
            $direction,
            ['asc', 'desc'],
            true
        )) {
            access::fail('Invalid sorting direction.');
        }

        if (
            !is_int($pagesize)
            || !in_array(
                $pagesize,
                self::PAGE_SIZES,
                true
            )
        ) {
            access::fail('Invalid records per page.');
        }

        if (
            !is_int($page)
            || $page < 0
            || $page > 1000000
        ) {
            access::fail('Invalid page number.');
        }


        // Identify eligible staff using system roles.

        $sqlparams = [
            'roleid' => $roleid,
            'systemcontext' =>
                \context_system::instance()->id,
            'guestid' => (int) ($CFG->siteguest ?? 0),
        ];


        // Count active course enrolments using the
        // same rules as the existing staff service.

        $plugins = array_keys(
            enrol_get_plugins(true)
        );

        $countsql = '0';

        if ($plugins) {

            [$insql, $enrolparams] =
                $DB->get_in_or_equal(
                    $plugins,
                    SQL_PARAMS_NAMED,
                    'enabledplugin'
                );

            $now = time();

            $sqlparams += $enrolparams;

            $sqlparams += [
                'useractive' => ENROL_USER_ACTIVE,
                'instanceenabled' => ENROL_INSTANCE_ENABLED,
                'starttime' => $now,
                'endtime' => $now,
                'sitecourse' => SITEID,
            ];

            $countsql = "
                (
                    SELECT COUNT(DISTINCT e.courseid)
                      FROM {user_enrolments} ue
                      JOIN {enrol} e
                        ON e.id = ue.enrolid
                      JOIN {course} c
                        ON c.id = e.courseid
                     WHERE ue.userid = u.id
                       AND ue.status = :useractive
                       AND e.status = :instanceenabled
                       AND e.enrol $insql
                       AND ue.timestart <= :starttime
                       AND (
                           ue.timeend = 0
                           OR ue.timeend > :endtime
                       )
                       AND c.id <> :sitecourse
                )
            ";
        }


        $sql = "
            SELECT
                u.id,
                u.firstname,
                u.lastname,
                u.idnumber,
                u.department,
                u.institution,
                u.email,
                $countsql AS coursecount
              FROM {user} u
             WHERE u.deleted = 0
               AND u.suspended = 0
               AND u.confirmed = 1
               AND u.id <> :guestid
               AND EXISTS (
                   SELECT 1
                     FROM {role_assignments} ra
                    WHERE ra.userid = u.id
                      AND ra.roleid = :roleid
                      AND ra.contextid = :systemcontext
               )
        ";


        $records = $DB->get_recordset_sql(
            $sql,
            $sqlparams
        );

        $eligible = [];

        try {

            foreach ($records as $user) {

                $row = [

                    'id' => (int)$user->id,

                    'type' => $type,

                    'name' => staff::name($user),

                    'designation' =>
                        (string)$user->idnumber,

                    'department' =>
                        trim((string)$user->department),

                    'school' =>
                        trim((string)$user->institution),

                    'email' =>
                        (string)$user->email,

                    'coursecount' =>
                        (int)$user->coursecount,

                ];


                $haystack = \core_text::strtolower(

                    implode(' ', [

                        $row['name'],

                        $row['designation'],

                        $row['department'],

                        $row['school'],

                    ])

                );


                if (
                    $search === ''
                    || str_contains($haystack, $search)
                ) {

                    $eligible[] = $row;

                }

            }

        } finally {

            $records->close();

        }


        // Unrestricted filter values.

        $all = [

            'department' => '',

            'school' => '',

            'coursestatus' => 'all',

        ];


        $requested = [

            'department' => $department,

            'school' => $school,

            'coursestatus' => $status,

        ];


        // Determine whether a user matches
        // a given combination of filters.

        $matches = static function(
            array $row,
            array $q
        ): bool {

            return (

                $q['department'] === ''

                || $row['department'] === $q['department']

            )

            && (

                $q['school'] === ''

                || $row['school'] === $q['school']

            )

            && (

                $q['coursestatus'] === 'all'

                || $q['coursestatus'] === (

                    $row['coursecount'] > 0

                        ? 'with'

                        : 'without'

                )

            );

        };


        $find = static fn(array $q): array =>

            array_values(

                array_filter(

                    $eligible,

                    static fn(array $row): bool =>

                        $matches($row, $q)

                )

            );


        // Remove selections that no longer have
        // matching records.

        $selection = $all;


        foreach ($all as $key => $default) {

            $candidate = array_replace(

                $selection,

                [$key => $requested[$key]]

            );


            if (

                $requested[$key] !== $default

                && $find($candidate)

            ) {

                $selection = $candidate;

            }

        }


        if ($selection !== $requested) {

            $page = 0;

        }


        // Department options depend on the selected
        // school, course status and search.

        $departments = self::unique_values(

            array_column(

                $find(

                    array_replace(

                        $selection,

                        ['department' => '']

                    )

                ),

                'department'

            )

        );


        // School options depend on the selected
        // department, course status and search.

        $schools = self::unique_values(

            array_column(

                $find(

                    array_replace(

                        $selection,

                        ['school' => '']

                    )

                ),

                'school'

            )

        );


        // Course status options depend on the selected
        // department, school and search.

        $statuses = array_values(

            array_unique(

                array_map(

                    static fn(array $row): string =>

                        $row['coursecount'] > 0

                            ? 'with'

                            : 'without',

                    $find(

                        array_replace(

                            $selection,

                            ['coursestatus' => 'all']

                        )

                    )

                )

            )

        );


        // Complete filtered result before pagination.

        $rows = $find($selection);


        // Sort the complete filtered result,
        // before taking a page.

        $multiplier = $direction === 'desc'
            ? -1
            : 1;

        usort(
            $rows,

            static function(
                array $a,
                array $b
            ) use ($sort, $multiplier): int {

                $comparison = $sort === 'coursecount'

                    ? $a['coursecount'] <=> $b['coursecount']

                    : self::compare_text(
                        (string) $a[$sort],
                        (string) $b[$sort]
                    );

                if ($comparison !== 0) {
                    return $comparison * $multiplier;
                }

                // Stable secondary ordering.
                return $a['id'] <=> $b['id'];
            }
        );


        $total = count($rows);

        $lastpage = max(
            0,
            (int) ceil($total / $pagesize) - 1
        );

        $page = min(
            $page,
            $lastpage
        );


        return [

            'rows' => array_slice(
                $rows,
                $page * $pagesize,
                $pagesize
            ),

            'total' => $total,

            'page' => $page,

            'pagesize' => $pagesize,

            'filters' => [

                'departments' => $departments,

                'schools' => $schools,

                'coursestatus' => $statuses,

            ],

            'selection' => $selection,
        ];
    }
}
