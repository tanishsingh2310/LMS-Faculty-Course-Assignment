<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class academic {

    private static ?array $categories = null;

    private static array $children = [];

    private static function load(): void {

        global $DB;

        if (self::$categories !== null) {
            return;
        }

        self::$categories = $DB->get_records(
            'course_categories',
            null,
            'sortorder ASC, id ASC',
            'id, parent, name, visible, sortorder'
        );

        foreach (self::$categories as $category) {
            self::$children[(int) $category->parent][] =
                $category;
        }
    }

    public static function category(int $id): \stdClass {

        self::load();

        if (!isset(self::$categories[$id])) {
            access::fail('The LearningPlex category does not exist.');
        }

        return self::$categories[$id];
    }

    public static function children(int $id): array {

        self::load();

        return self::$children[$id] ?? [];
    }

    public static function raw_years(): array {

        $years = [];

        $prefix = config::year_prefix();

        $names = config::semester_names();

        foreach (self::children(0) as $year) {

            if (!str_starts_with(trim($year->name), $prefix)) {
                continue;
            }

            $semesters = [];

            foreach (self::children((int) $year->id) as $semester) {

                $code = array_search(
                    trim($semester->name),
                    $names,
                    true
                );

                if ($code === false) {
                    continue;
                }

                $semesters[] = [
                    'id' => (int) $semester->id,
                    'name' => $semester->name,
                    'code' => $code,
                ];
            }

            $years[] = [
                'id' => (int) $year->id,
                'name' => $year->name,
                'semesters' => $semesters,
            ];
        }

        $configured = (int) config::get('currentyear', 0);

        $current = in_array(
            $configured,
            array_column($years, 'id'),
            true
        ) ? $configured : 0;

        return [
            'currentyearid' => $current,
            'years' => $years,
        ];
    }

    public static function years(): array {

    $state = rollover::decorate(
        self::raw_years()
    );

    $choices = self::semester_choices($state);

    $saved = (int) config::get(
        'currentsemester',
        0
    );


    // Validate that the saved semester belongs
    // to the currently active academic year.

    $state['currentsemesterid'] =
        isset($choices[$saved])
            ? $saved
            : 0;


    $state['currentsemestername'] =
        $choices[$state['currentsemesterid']]
            ?? '';


    // Mark the current semester for the frontend.

    foreach ($state['years'] as &$year) {

        foreach ($year['semesters'] as &$semester) {

            $semester['iscurrent'] =
                $semester['id']
                === $state['currentsemesterid'];
        }

        unset($semester);
    }

    unset($year);

    return $state;
}


// Return valid semesters belonging to
// the current academic year only.

public static function semester_choices(
    array $state
): array {

    foreach ($state['years'] as $year) {

        if ($year['id'] !== $state['currentyearid']) {
            continue;
        }

        $counts = array_count_values(
            array_column(
                $year['semesters'],
                'code'
            )
        );

        $choices = [];

        foreach ($year['semesters'] as $semester) {

            // Reject ambiguous duplicate semester names.

            if (
                ($counts[$semester['code']] ?? 0) === 1
            ) {

                $choices[$semester['id']] =
                    $semester['name'];
            }
        }

        return $choices;
    }

    return [];
}
    public static function require_scope(
        int $yearid,
        int $semesterid
    ): array {

        foreach (self::years()['years'] as $year) {

            if ($year['id'] !== $yearid) {
                continue;
            }

            foreach ($year['semesters'] as $semester) {

                if ($semester['id'] === $semesterid) {
                    return [
                        'year' => $year,
                        'semester' => $semester,
                    ];
                }
            }
        }

        access::fail('Invalid academic year or semester.');
    }

    public static function path(int $id): array {

        $path = [];
        $visited = [];

        while ($id > 0) {

            if (isset($visited[$id])) {
                access::fail('Circular category hierarchy.');
            }

            $visited[$id] = true;

            $category = self::category($id);

            array_unshift($path, $category);

            $id = (int) $category->parent;
        }

        return $path;
    }

    public static function scope(int $categoryid): array {

        $path = self::path($categoryid);

        if (count($path) < 2) {
            access::fail(
                'The category is not within an academic semester.'
            );
        }

        $yearid = (int) $path[0]->id;
        $semesterid = (int) $path[1]->id;

        $scope = self::require_scope($yearid, $semesterid);

        $names = array_map(
            static fn($category) => $category->name,
            array_slice($path, 1)
        );

        return [
            'yearid' => $yearid,
            'semesterid' => $semesterid,
            'yearname' => $scope['year']['name'],
            'semestername' => $scope['semester']['name'],
            'semestercode' => $scope['semester']['code'],
            'categorypath' => implode(' / ', $names),
            'yearstatus' => $scope['year']['status'],
            'cataloguewritable' => $scope['year']['cataloguewritable'],
            'assignmentwritable' => $scope['year']['assignmentwritable'],
        ];
    }

    public static function require_category(
        int $categoryid,
        int $yearid,
        int $semesterid
    ): array {

        $scope = self::scope($categoryid);

        if (
            $scope['yearid'] !== $yearid
            || $scope['semesterid'] !== $semesterid
        ) {
            access::fail(
                'The category is outside the selected semester.'
            );
        }

        return $scope;
    }

    public static function descendants(int $id): array {

        $result = [];
        $stack = [self::category($id)];

        while ($stack) {

            $category = array_pop($stack);

            $categoryid = (int) $category->id;

            if (isset($result[$categoryid])) {
                continue;
            }

            $result[$categoryid] = $category;

            foreach (
                array_reverse(self::children($categoryid))
                as $child
            ) {
                $stack[] = $child;
            }
        }

        return $result;
    }

    public static function options(
        int $yearid,
        int $semesterid
    ): array {

        self::require_scope($yearid, $semesterid);

        $rows = [];

        foreach (self::descendants($semesterid) as $category) {

            $scope = self::scope((int) $category->id);

            $rows[] = [
                'id' => (int) $category->id,
                'parent' => (int) $category->parent,
                'name' => $category->name,
                'path' => $scope['categorypath'],
                'visible' => (bool) $category->visible,
            ];
        }

        return ['categories' => $rows];
    }

    public static function reference(): array {

        $rows = [];

        foreach (self::years()['years'] as $year) {

            foreach ($year['semesters'] as $semester) {

                $options = self::options(
                    $year['id'],
                    $semester['id']
                );

                foreach ($options['categories'] as $category) {

                    $rows[] = [
                        'categoryid' => $category['id'],
                        'yearid' => $year['id'],
                        'semesterid' => $semester['id'],
                        'yearname' => $year['name'],
                        'cataloguewritable' => $year['cataloguewritable'],
                        'semestername' => $semester['name'],
                        'path' => $year['name']
                            . ' / ' . $category['path'],
                    ];
                }
            }
        }

        return ['categories' => $rows];
    }
}