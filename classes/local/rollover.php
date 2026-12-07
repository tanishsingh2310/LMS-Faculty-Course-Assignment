<?php
namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

/** Year activation, immutable copy outcomes and retryable catalogue copying. */
final class rollover {
    public const RUN = 'local_fm_rollover';
    public const ITEM = 'local_fm_rollitem';
    private const BATCH = 50;

    public static function rank(string $name): int {
        $name = trim($name);
        $prefix = config::year_prefix();
        if (!str_starts_with($name, $prefix)) {
            return 0;
        }
        $suffix = trim(substr($name, strlen($prefix)));
        if (!preg_match('/^([0-9]{4})\s*[-–—]\s*([0-9]{4}|[0-9]{2})$/uD', $suffix, $m)) {
            return 0;
        }
        $start = (int)$m[1];
        $next = $start + 1;
        if ($start < 1000 || $next > 9999) {
            return 0;
        }
        // Accept the university's shortened ending year, including century transitions.
        $expected = strlen($m[2]) === 2 ? $next % 100 : $next;
        return (int)$m[2] === $expected ? $start : 0;
    }

    private static function latest() {
        global $DB;
        $rows = $DB->get_records(self::RUN, null, 'startyear DESC', '*', 0, 1);
        return reset($rows) ?: null;
    }

    /** Return the saved selection even if its category configuration needs repair. */
    public static function selected_year_id(): int {
        $last = self::latest();
        return $last ? (int)$last->targetyear : (int)config::get('currentyear', 0);
    }

    /** Choices for the native administration setting. No mutation happens here. */
    public static function setting_choices(): array {
        $current = self::selected_year_id();
        $state = academic::years();
        $last = self::latest();
        $choices = $current ? [] : [0 => get_string('choose', config::COMPONENT)];
        $years = $state['years'];
        usort($years, static fn($a, $b) => $a['startyear'] <=> $b['startyear']);
        foreach ($years as $year) {
            if ($year['id'] === $current) {
                $choices[$current] = $year['name'] . ' — ' . get_string(
                    $year['status'] === 'current' ? 'yearcurrent' : 'yearconfigurationinvalid', config::COMPONENT);
                continue;
            }
            if (!is_siteadmin() || !$year['validyear'] || $year['closed'] || ($last && $last->status !== 'complete')) {
                continue;
            }
            if ($state['activationrank'] && $year['startyear'] !== $state['activationrank'] + 1) {
                continue;
            }
            if (!self::has_valid_semesters($year)) {
                continue;
            }
            $choices[$year['id']] = $year['name'];
        }
        if ($current && !isset($choices[$current])) {
            $choices = [$current => get_string('yearselectionunavailable', config::COMPONENT, $current)] + $choices;
        }
        return $choices;
    }

    /** Never infer a year from category ID or display order. */
    public static function decorate(array $raw): array {
        $last = self::latest();
        $current = $last ? (int)$last->targetyear : (int)$raw['currentyearid'];
        $counts = [];
        $closedids = $last ? array_map('intval', json_decode($last->closedyears, true, 32, JSON_THROW_ON_ERROR)) : [];
        foreach ($raw['years'] as &$year) {
            $year['startyear'] = self::rank($year['name']);
            $counts[$year['startyear']] = ($counts[$year['startyear']] ?? 0) + 1;
        }
        unset($year);
        $rank = $last ? (int)$last->startyear : 0;
        $validcurrent = false;
        foreach ($raw['years'] as $year) {
            if ($year['id'] === $current && $year['startyear'] > 0 && $counts[$year['startyear']] === 1
                    && (!$last || $year['startyear'] === $rank)) {
                $rank = $year['startyear'];
                $validcurrent = true;
            }
        }
        $validcurrent = $validcurrent && !in_array($current, $closedids, true);
        foreach ($raw['years'] as &$year) {
            $valid = $year['startyear'] > 0 && $counts[$year['startyear']] === 1;
            $status = in_array($year['id'], $closedids, true) ? 'locked' : (!$valid || !$validcurrent ? 'unavailable' : ($year['startyear'] < $rank ? 'locked' :
                ($year['id'] === $current ? 'current' : ($year['startyear'] > $rank ? 'upcoming' : 'locked'))));
            $year['status'] = $status;
            $year['cataloguewritable'] = in_array($status, ['current', 'upcoming'], true);
            $year['assignmentwritable'] = $status === 'current';
            $year['validyear'] = $valid;
            $year['closed'] = in_array($year['id'], $closedids, true);
        }
        unset($year);
        $raw['currentyearid'] = $validcurrent && !in_array($current, $closedids, true) ? $current : 0;
        $raw['canactivate'] = is_siteadmin();
        $raw['activationrank'] = $rank;
        return $raw;
    }

    public static function require_catalogue(int $categoryid): void {
        if (!academic::scope($categoryid)['cataloguewritable']) {
            access::fail('This academic year is read-only. Catalogue changes are not permitted.');
        }
    }

    public static function require_assignment(int $yearid): void {
        if ($yearid <= 0 || academic::years()['currentyearid'] !== $yearid) {
            access::fail('Assignments and unassignments are permitted only in the current academic year.');
        }
    }

    private static function year(int $id, array $academic): array {
        foreach ($academic['years'] as $year) {
            if ($year['id'] === $id && $year['validyear']) { return $year; }
        }
        access::fail('Select an unambiguous academic year named with consecutive years (for example Academic Year 2027-28 or Academic Year 2027-2028).');
    }

    private static function has_valid_semesters(array $year): bool {

        $counts = array_count_values(
            array_column($year['semesters'], 'code')
        );

        $odd = $counts['odd'] ?? 0;
        $even = $counts['even'] ?? 0;

        return $odd <= 1
            && $even <= 1
            && $odd + $even >= 1;
    }


    private static function semester(array $year, string $code): array {
        $matches = array_values(array_filter($year['semesters'], static fn($s) => $s['code'] === $code));
        if (count($matches) !== 1) {
            access::fail('Missing or ambiguous ' . $code . ' semester in ' . $year['name'] . '.');
        }
        return $matches[0];
    }

    /** Map each segment independently; never use IDs from the source year. */
    public static function destination(int $categoryid, array $source, array $target): int {
        $path = academic::path($categoryid);
        if (count($path) < 2 || (int)$path[0]->id !== $source['id']) {
            access::fail('The source category is no longer in the original academic year.');
        }
        $sourcecode = null;
        foreach ($source['semesters'] as $semester) {
            if ($semester['id'] === (int)$path[1]->id) { $sourcecode = $semester['code']; break; }
        }
        if ($sourcecode === null) { access::fail('The source category is not in a configured semester.'); }
        $oldsem = self::semester($source, $sourcecode);
        if ($oldsem['id'] !== (int)$path[1]->id) { access::fail('Ambiguous source semester.'); }
        $id = self::semester($target, $sourcecode)['id'];
        foreach (array_slice($path, 2) as $segment) {
            // Exact name matching intentionally does not guess renamed categories.
            $siblings = array_filter(academic::children((int)$segment->parent), static fn($c) => trim($c->name) === trim($segment->name));
            if (count($siblings) !== 1) { access::fail('Ambiguous source category: ' . $segment->name); }
            $matches = array_values(array_filter(academic::children($id),
                static fn($c) => trim($c->name) === trim($segment->name)));
            if (count($matches) !== 1) {
                access::fail('Missing or ambiguous destination category: ' . implode(' / ', array_map(static fn($c) => $c->name, array_slice($path, 2))));
            }
            $id = (int)$matches[0]->id;
        }
        return $id;
    }

    private static function source_courses(?array $source): array {
        global $DB;
        if (!$source) { return []; }
        $ids = [];
        foreach ($source['semesters'] as $semester) {
            foreach (academic::descendants($semester['id']) as $category) { $ids[] = (int)$category->id; }
        }
        if (!$ids) { return []; }
        [$sql, $params] = $DB->get_in_or_equal(array_unique($ids), SQL_PARAMS_NAMED, 'rollcat');
        return $DB->get_records_select(catalogue::TABLE, "active = 1 AND categoryid $sql", $params, 'id ASC');
    }

    private static function inspect(\stdClass $course, array $source, array $target): array {
        global $DB;
        $result = ['sourceid' => (int)$course->id, 'fullname' => $course->fullname,
            'sourcepath' => '', 'targetpath' => '', 'targetcategory' => 0, 'targetid' => 0,
            'status' => 'ready', 'message' => 'Ready to copy.'];
        try {
            $result['sourcepath'] = implode(' / ', array_map(static fn($c) => $c->name, array_slice(academic::path((int)$course->categoryid), 1)));
            $id = self::destination((int)$course->categoryid, $source, $target);
            $result['targetcategory'] = $id;
            $result['targetpath'] = implode(' / ', array_map(static fn($c) => $c->name, array_slice(academic::path($id), 1)));
            $existing = $DB->get_record(catalogue::TABLE, ['categoryid' => $id, 'namekey' => catalogue::namekey($course->fullname)]);
            if ($existing) {
                $result['status'] = 'existing';
                $result['targetid'] = (int)$existing->id;
                $result['message'] = 'Destination course already exists; preserved without changes.';
            } else {
                catalogue::fullname($course->fullname);
                catalogue::overview($course->overview);
                $image = images::get((int)$course->id);
                if (!$image || $image->get_mimetype() !== 'image/png') { access::fail('The source PNG image is missing or invalid.'); }
            }
        } catch (\Throwable $error) {
            $result['status'] = 'blocked';
            $result['message'] = access::safe_message($error);
        }
        return $result;
    }

    private static function plan(int $targetid): array {
        $academic = academic::years();
        $target = self::year($targetid, $academic);
        if ($target['closed']) { access::fail('A previously closed academic year cannot be reopened.'); }
        if (!self::has_valid_semesters($target)) {
            access::fail('The selected year must contain at least one recognized, unambiguous semester.');
        }
        $last = self::latest();
        $rank = $academic['activationrank'];
        if ($last && $last->status !== 'complete') { access::fail('Finish the current rollover before activating another year.'); }
        if ($rank && $target['startyear'] !== $rank + 1 &&
            !(!$last && $targetid === $academic['currentyearid'])) {
            access::fail('Activate only the next consecutive academic year. Previously closed years cannot be reopened.');
        }
        $matches = array_values(array_filter($academic['years'], static fn($y) => $y['startyear'] === $target['startyear'] - 1));
        if (count($matches) > 1) { access::fail('The preceding academic year is ambiguous.'); }
        $source = $matches[0] ?? null;
        if ($source && !self::has_valid_semesters($source)) {
            access::fail('The preceding year contains missing or ambiguous semester configuration.');
        }
        if ($rank && $target['startyear'] === $rank + 1 && (!$source || $source['id'] !== $academic['currentyearid'])) {
            access::fail('The current academic year must be the source of the next rollover.');
        }
        $rows = [];
        foreach (self::source_courses($source) as $course) {
            $rows[] = self::inspect($course, $source, $target);
        }
        return ['source' => $source, 'target' => $target, 'rows' => $rows];
    }

    private static function require_admin(): void {
        if (!is_siteadmin()) { access::fail('Only a LearningPlex site administrator may activate an academic year or retry rollover.'); }
    }

    private static function queue(int $runid, array $row): void {
        global $DB;
        $DB->insert_record(self::ITEM, (object)[
            'runid' => $runid, 'sourceid' => $row['sourceid'], 'fullname' => $row['fullname'],
            'sourcepath' => $row['sourcepath'], 'targetpath' => $row['targetpath'],
            'targetid' => 0, 'status' => 'pending', 'message' => 'Queued for automatic copy.', 'timemodified' => time(),
        ]);
    }

    /** Called only by the native plugin settings field, never by the page API. */
    public static function activate_from_settings(int $targetid): void {
        global $DB;
        $lock = access::lock();
        try {
            // Re-read under the same lock used by every assignment/catalogue mutation.
            // Saving unrelated settings or resubmitting the same choice must not queue another run.
            if ($targetid === self::selected_year_id()) { return; }
            self::require_admin();
            if ($targetid <= 0) { access::fail('The current academic year cannot be cleared.'); }
            $plan = self::plan($targetid);
            $last = self::latest();
            $closed = $last ? json_decode($last->closedyears, true, 32, JSON_THROW_ON_ERROR) : [];
            foreach (academic::years()['years'] as $year) {
                if ($year['startyear'] && $year['startyear'] < $plan['target']['startyear']) { $closed[] = $year['id']; }
            }
            $closed = array_values(array_unique(array_map('intval', $closed)));
            $transaction = $DB->start_delegated_transaction();
            try {
                $id = (int)$DB->insert_record(self::RUN, (object)[
                    'sourceyear' => $plan['source']['id'] ?? 0, 'targetyear' => $targetid,
                    'sourcename' => $plan['source']['name'] ?? 'No preceding year', 'targetname' => $plan['target']['name'],
                    'startyear' => $plan['target']['startyear'], 'closedyears' => json_encode($closed, JSON_THROW_ON_ERROR), 'status' => $plan['rows'] ? 'pending' : 'complete',
                    'timecreated' => time(), 'timemodified' => time(),
                ]);
                foreach ($plan['rows'] as $row) { self::queue($id, $row); }
                // The durable run record is the authoritative current-year state, not a directly writable configuration value.
                $transaction->allow_commit();
            } catch (\Throwable $error) { $transaction->rollback($error); }
        } finally { $lock->release(); }
    }

    public static function status(): array {
        global $DB;
        $runs = [];
        foreach ($DB->get_records(self::RUN, null, 'startyear DESC') as $run) {
            $rows = array_values($DB->get_records(self::ITEM, ['runid' => $run->id], 'id ASC'));
            $counts = ['pending'=>0, 'copied'=>0, 'existing'=>0, 'blocked'=>0];
            foreach ($rows as $row) { $counts[$row->status]++; }
            $data = (array)$run;
            foreach (['id','sourceyear','targetyear','startyear','timecreated','timemodified'] as $field) { $data[$field] = (int)$data[$field]; }
            unset($data['closedyears']);
            $runs[] = $data + ['rows'=>$rows, 'counts'=>$counts];
        }
        return academic::years() + ['runs'=>$runs];
    }

    public static function retry(int $runid): array {
        global $DB;
        self::require_admin();
        $lock = access::lock();
        try {
            $run = self::latest();
            if (!$run || (int)$run->id !== $runid || !$run->sourceyear) { access::fail('Only the current rollover with a source year can be retried.'); }
            $academic = academic::years();
            if ($academic['currentyearid'] !== (int)$run->targetyear) { access::fail('The active year configuration must be repaired first.'); }
            $source = self::year((int)$run->sourceyear, $academic);
            $target = self::year((int)$run->targetyear, $academic);
            $transaction = $DB->start_delegated_transaction();
            try {
                foreach (self::source_courses($source) as $course) {
                    if (!$DB->record_exists(self::ITEM, ['runid'=>$runid, 'sourceid'=>$course->id])) {
                        self::queue($runid, self::inspect($course, $source, $target));
                    }
                }
                $DB->set_field(self::ITEM, 'status', 'pending', ['runid'=>$runid, 'status'=>'blocked']);
                $DB->set_field(self::RUN, 'status', 'pending', ['id'=>$runid]);
                $DB->set_field(self::RUN, 'timemodified', time(), ['id'=>$runid]);
                $transaction->allow_commit();
            } catch (\Throwable $error) { $transaction->rollback($error); }
        } finally { $lock->release(); }
        self::process();
        return self::status();
    }

    public static function run_now(): array {
        self::require_admin();
        self::process();
        return self::status();
    }

    /** Scheduled and manual processing use exactly the same shared write lock. */
    public static function process(): void {
        global $DB, $CFG;
        require_once($CFG->libdir . '/filelib.php');
        $lock = access::lock();
        try {
            $run = self::latest();
            if (!$run || $run->status !== 'pending') { return; }
            $academic = academic::years();
            if ($academic['currentyearid'] !== (int)$run->targetyear) { access::fail('The active academic year is no longer valid.'); }
            $source = self::year((int)$run->sourceyear, $academic);
            $target = self::year((int)$run->targetyear, $academic);
            if ($source['startyear'] + 1 !== $target['startyear']) { access::fail('The source and target years no longer match.'); }
            $items = $DB->get_records(self::ITEM, ['runid'=>$run->id, 'status'=>'pending'], 'id ASC', '*', 0, self::BATCH);
            foreach ($items as $item) {
                $course = $DB->get_record(catalogue::TABLE, ['id'=>$item->sourceid, 'active'=>1]);
                $row = $course ? self::inspect($course, $source, $target) : ['status'=>'blocked', 'message'=>'The source course is missing or archived.', 'targetid'=>0, 'targetpath'=>''];
                $transaction = $DB->start_delegated_transaction();
                try {
                    if ($row['status'] === 'ready') {
                        $image = images::get((int)$course->id);
                        if (!$image) { access::fail('The source PNG image is missing.'); }
                        $now = time();
                        $id = (int)$DB->insert_record(catalogue::TABLE, (object)[
                            'categoryid'=>$row['targetcategory'], 'fullname'=>$course->fullname, 'overview'=>$course->overview,
                            'namekey'=>catalogue::namekey($course->fullname), 'active'=>1, 'everassigned'=>0,
                            'createdby'=>0, 'timecreated'=>$now, 'timemodified'=>$now,
                        ]);
                        get_file_storage()->create_file_from_storedfile([
                            'contextid'=>\context_system::instance()->id, 'component'=>config::COMPONENT,
                            'filearea'=>images::AREA, 'itemid'=>$id, 'filepath'=>'/', 'filename'=>images::FILENAME, 'userid'=>0,
                        ], $image);
                        $row['targetid'] = $id;
                        $row['status'] = 'copied';
                        $row['message'] = 'Course catalogue entry and PNG copied. No instructor or actual course copied.';
                    }
                    $item->targetid = $row['targetid'];
                    $item->targetpath = $row['targetpath'];
                    $item->status = $row['status'];
                    $item->message = $row['message'];
                    $item->timemodified = time();
                    $DB->update_record(self::ITEM, $item);
                    $transaction->allow_commit();
                } catch (\Throwable $error) {
                    try { $transaction->rollback($error); } catch (\Throwable $rolledback) {
                        $item->targetid = 0; $item->status = 'blocked';
                        $item->message = access::safe_message($rolledback); $item->timemodified = time();
                        $DB->update_record(self::ITEM, $item);
                    }
                }
            }
            $run->status = $DB->record_exists(self::ITEM, ['runid'=>$run->id, 'status'=>'pending']) ? 'pending' :
                ($DB->record_exists(self::ITEM, ['runid'=>$run->id, 'status'=>'blocked']) ? 'blocked' : 'complete');
            $run->timemodified = time();
            $DB->update_record(self::RUN, $run);
        } finally { $lock->release(); }
    }
}
