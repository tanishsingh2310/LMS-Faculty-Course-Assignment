<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class config {

    public const COMPONENT = 'local_facultymanager';

    public const TYPES = [
        'visiting',
        'lab',
        'teaching',
    ];

    // Internal staff type identifiers remain stable for existing assignments and React routes.
    public const ROLE_SHORTNAMES = [
        'visiting' => 'visiting',
        'lab' => 'lab',
        'teaching' => 'faculty',
    ];

    public const MAX_OVERVIEW = 10000;

    public const MAX_IMAGE = 5 * 1024 * 1024;

    public const MAX_CSV = 1024 * 1024;

    public const MAX_ZIP = 50 * 1024 * 1024;

    public const MAX_EXTRACTED = 100 * 1024 * 1024;

    public const MAX_ROWS = 200;

    public const MAX_IMAGES = 200;

    public const MAX_PIXELS = 16000000;

    public static function get(string $key, $default = null) {

        $value = get_config(self::COMPONENT, $key);

        return $value === false ? $default : $value;
    }

    public static function type(string $type): string {

        if (!in_array($type, self::TYPES, true)) {
            access::fail('Invalid staff type.');
        }

        return $type;
    }

    public static function role(
        string $type,
        bool $course = false,
        bool $required = true
    ): int {

        global $DB;

        self::type($type);

        $shortname = self::ROLE_SHORTNAMES[$type];
        // Look up the existing university role, not a configurable or hard-coded database ID.
        $roles = $DB->get_records('role', ['shortname' => $shortname], 'id ASC', 'id, shortname');
        $role = count($roles) === 1 ? reset($roles) : null;
        $id = $role && $role->shortname === $shortname ? (int)$role->id : 0;
        $contextlevel = $course ? CONTEXT_COURSE : CONTEXT_SYSTEM;
        $valid = $id > 0 && in_array($contextlevel, array_map('intval', get_role_contextlevels($id)), true);

        if (!$valid) {
            if ($required) {
                $contextname = $course ? 'Course' : 'System';
                access::fail('The fixed LearningPlex role "' . $shortname . '" is missing or not permitted in the '
                    . $contextname . ' context. Check the existing role definition in Site administration.');
            }
            return 0;
        }

        return $id;
    }

    public static function year_prefix(): string {

        $prefix = trim((string) self::get(
            'yearprefix',
            'Academic Year'
        ));

        if ($prefix === '') {
            access::fail('Academic year prefix is not configured.');
        }

        return $prefix;
    }

    public static function semester_names(): array {

        $odd = trim((string) self::get(
            'oddsemester',
            'Odd Sem'
        ));

        $even = trim((string) self::get(
            'evensemester',
            'Even Sem'
        ));

        if (!$odd || !$even || $odd === $even) {
            access::fail('Configure distinct semester names.');
        }

        return [
            'odd' => $odd,
            'even' => $even,
        ];
    }
}