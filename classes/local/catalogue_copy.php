<?php
namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Manual catalogue copying.
 * Never activates an academic year.
 */
final class catalogue_copy {

    private const BATCH = 50;

    private static function scope(
        int $year,
        int $semester,
        bool $target = false
    ): array {

        $scope = academic::require_scope(
            $year,
            $semester
        );

        $y = $scope['year'];
        $s = $scope['semester'];

        if (
            !$y['validyear']
            || $y['status'] === 'unavailable'
        ) {
            access::fail('Select a valid academic year.');
        }

        $matches = array_filter(
            $y['semesters'],
            static fn($x) => $x['code'] === $s['code']
        );

        if (count($matches) !== 1) {
            access::fail('The selected semester is ambiguous.');
        }

        if ($target && !$y['cataloguewritable']) {
            access::fail(
                'The destination academic year is read-only.'
            );
        }

        return academic::descendants($semester);
    }

    private static function scopes(
        int $sy,
        int $ss,
        int $ty,
        int $ts
    ): array {

        if ($ss === $ts) {
            access::fail(
                'Choose different source and destination semesters.'
            );
        }

        return [
            self::scope($sy, $ss),
            self::scope($ty, $ts, true)
        ];
    }

    private static function path(int $id): string {

        return implode(
            ' / ',
            array_map(
                static fn($c) => $c->name,
                academic::path($id)
            )
        );
    }

    /**
     * Match identical relative category paths
     * between source and destination semesters.
     */
    private static function automatic(
        int $id,
        int $targetsemester
    ): int {

        foreach (
            array_slice(academic::path($id), 2)
            as $part
        ) {

            $same = static fn($c) =>
                trim($c->name) === trim($part->name);

            $source = array_filter(
                academic::children((int)$part->parent),
                $same
            );

            $target = array_values(
                array_filter(
                    academic::children($targetsemester),
                    $same
                )
            );

            if (
                count($source) !== 1
                || count($target) !== 1
            ) {
                return 0;
            }

            $targetsemester = (int)$target[0]->id;
        }

        return $targetsemester;
    }

    /**
     * Validate one source course and destination.
     */
    private static function inspect(
        \stdClass $course,
        int $target,
        array $targets
    ): array {

        global $DB;

        $row = [
            'sourceid' => (int)$course->id,
            'fullname' => $course->fullname,
            'sourcepath' => self::path(
                (int)$course->categoryid
            ),
            'targetcategory' => $target,
            'targetpath' => '',
            'targetid' => 0,
            'status' => 'blocked',
            'message' => '',
            'fingerprint' => '',
        ];

        if (!isset($targets[$target])) {

            $row['message'] =
                'Select an existing destination category.';

            return $row;
        }

        $row['targetpath'] = self::path($target);

        try {

            $name = catalogue::fullname(
                $course->fullname
            );

            $existing = $DB->get_record(
                catalogue::TABLE,
                [
                    'categoryid' => $target,
                    'namekey' => catalogue::namekey($name),
                ]
            );

            if ($existing) {

                $row['targetid'] = (int)$existing->id;
                $row['status'] = 'existing';

                $row['message'] =
                    'Destination already exists '
                    . '(including archived entries). No changes.';

                return $row;
            }

            $overview = catalogue::overview(
                $course->overview
            );

            $image = images::get((int)$course->id);

            if (
                !$image
                || $image->get_mimetype() !== 'image/png'
                || !$image->get_filesize()
                || $image->get_filesize() > config::MAX_IMAGE
            ) {

                access::fail(
                    'The source PNG image is missing or invalid.'
                );
            }

            $row['fingerprint'] = hash(
                'sha256',
                json_encode([
                    (int)$course->id,
                    (int)$course->categoryid,
                    $name,
                    $overview,
                    $image->get_contenthash(),
                    $target,
                    $row['sourcepath'],
                    $row['targetpath'],
                ], JSON_THROW_ON_ERROR)
            );

            $row['status'] = 'ready';

            $row['message'] =
                'Ready to copy catalogue metadata and image.';

        } catch (\Throwable $e) {

            $row['message'] = access::safe_message($e);
        }

        return $row;
    }

    /**
     * Validate mappings and reject duplicate source IDs.
     */
    private static function mappings(
        array $rows,
        bool $commit
    ): array {

        if (
            count($rows) >
            ($commit ? self::BATCH : 1000)
        ) {

            access::fail(
                'Too many mappings in one request.'
            );
        }

        $result = [];

        foreach ($rows as $r) {

            if (
                !is_array($r)
                || !is_int($r['sourceid'] ?? null)
                || $r['sourceid'] < 1
                || !is_int($r['targetcategory'] ?? null)
                || $r['targetcategory'] < 1
                || isset($result[$r['sourceid']])
            ) {

                access::fail(
                    'Invalid or duplicate course mapping.'
                );
            }

            if (
                $commit
                && (
                    !is_string($r['fingerprint'] ?? null)
                    || !preg_match(
                        '/^[a-f0-9]{64}$/D',
                        $r['fingerprint']
                    )
                )
            ) {

                access::fail(
                    'Preview the selected courses before copying.'
                );
            }

            $result[$r['sourceid']] = $r;
        }

        return $result;
    }

    /**
     * Read-only copy preview.
     */
    public static function preview(
        int $sy,
        int $ss,
        int $ty,
        int $ts,
        array $overrides
    ): array {

        global $DB;

        [$sources, $targets] = self::scopes(
            $sy, $ss, $ty, $ts
        );

        $map = self::mappings($overrides, false);

        foreach ($map as $r) {

            if (!isset($targets[$r['targetcategory']])) {

                access::fail(
                    'A selected category is outside '
                    . 'the destination semester.'
                );
            }
        }

        [$sql, $params] = $DB->get_in_or_equal(
            array_keys($sources),
            SQL_PARAMS_NAMED,
            'copycat'
        );

        $courses = $DB->get_records_select(
            catalogue::TABLE,
            "active = 1 AND categoryid $sql",
            $params,
            'id ASC'
        );

        $rows = [];

        foreach ($courses as $course) {

            $id = (int)$course->id;

            $target = $map[$id]['targetcategory']
                ?? self::automatic(
                    (int)$course->categoryid,
                    $ts
                );

            $rows[] = self::inspect(
                $course,
                $target,
                $targets
            );

            unset($map[$id]);
        }

        if ($map) {

            access::fail(
                'A mapped source course is no longer '
                . 'available. Preview again.'
            );
        }

        return [
            'rows' => $rows,
            'categories' =>
                academic::options($ty, $ts)['categories'],
        ];
    }

    /**
     * Copy a validated batch of catalogue entries.
     * Existing destination entries are never overwritten.
     */
    public static function run(
        int $sy,
        int $ss,
        int $ty,
        int $ts,
        array $rows
    ): array {

        global $DB, $USER;

        $map = self::mappings($rows, true);

        if (!$map) {

            access::fail(
                'Select at least one ready course.'
            );
        }

        $lock = access::lock();

        try {

            [$sources, $targets] = self::scopes(
                $sy, $ss, $ty, $ts
            );

            $result = [];

            $transaction =
                $DB->start_delegated_transaction();

            try {

                foreach ($map as $id => $r) {

                    $course = $DB->get_record(
                        catalogue::TABLE,
                        [
                            'id' => $id,
                            'active' => 1
                        ]
                    );

                    if (
                        !$course
                        || !isset(
                            $sources[(int)$course->categoryid]
                        )
                        || !isset(
                            $targets[$r['targetcategory']]
                        )
                    ) {

                        access::fail(
                            'A source course or destination '
                            . 'category changed. Preview again.'
                        );
                    }

                    $row = self::inspect(
                        $course,
                        $r['targetcategory'],
                        $targets
                    );

                    if ($row['status'] === 'existing') {

                        $result[] = $row;

                        continue;
                    }

                    if (
                        $row['status'] !== 'ready'
                        || !hash_equals(
                            $row['fingerprint'],
                            $r['fingerprint']
                        )
                    ) {

                        access::fail(
                            'Source or destination changed for '
                            . $course->fullname
                            . '. Preview again.'
                        );
                    }

                    $image = images::get($id);

                    if (!$image) {

                        access::fail(
                            'The source image is missing. Preview again.'
                        );
                    }

                    $now = time();

                    $name = catalogue::fullname(
                        $course->fullname
                    );

                    // Create catalogue metadata only.

                    $newid = (int)$DB->insert_record(
                        catalogue::TABLE,
                        (object)[

                            'categoryid' =>
                                $r['targetcategory'],

                            'fullname' =>
                                $name,

                            'overview' =>
                                catalogue::overview(
                                    $course->overview
                                ),

                            'namekey' =>
                                catalogue::namekey($name),

                            'active' =>
                                1,

                            'everassigned' =>
                                0,

                            'createdby' =>
                                (int)$USER->id,

                            'timecreated' =>
                                $now,

                            'timemodified' =>
                                $now,
                        ]
                    );

                    // Copy the existing PNG using
                    // the native File API.

                    get_file_storage()
                        ->create_file_from_storedfile(
                            [

                                'contextid' =>
                                    \context_system::instance()->id,

                                'component' =>
                                    config::COMPONENT,

                                'filearea' =>
                                    images::AREA,

                                'itemid' =>
                                    $newid,

                                'filepath' =>
                                    '/',

                                'filename' =>
                                    images::FILENAME,

                                'userid' =>
                                    0,

                            ],
                            $image
                        );

                    $row['targetid'] = $newid;
                    $row['status'] = 'copied';

                    $row['message'] =
                        'Catalogue entry and PNG copied. '
                        . 'No actual course or instructor copied.';

                    $result[] = $row;
                }

                $transaction->allow_commit();

            } catch (\Throwable $e) {

                $transaction->rollback($e);
            }

            return ['rows' => $result];

        } finally {

            $lock->release();
        }
    }
}