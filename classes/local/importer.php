<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class importer {

    private static function safe_filename(string $name): bool {

        return $name !== ''
            && strpbrk($name, '<>:"/\\|?*') === false
            && !preg_match('/[\x00-\x1F\x7F]/', $name)
            && !str_starts_with($name, '.')
            && !preg_match('/[. ]$/', $name);
    }

    private static function image_name(string $fullname): string {

        return catalogue::normalize($fullname . '.png');
    }

    private static function key(
        int $categoryid,
        string $fullname
    ): string {

        return $categoryid . ':' . catalogue::namekey($fullname);
    }

    /**
     * Strict comma-separated CSV parser.
     *
     * Supports quoted fields, escaped double quotes,
     * UTF-8 text and multiline course overviews.
     */
    private static function parse_csv(string $path): array {

        $text = file_get_contents($path);

        if ($text === false || !mb_check_encoding($text, 'UTF-8')) {
            access::fail('The CSV must use valid UTF-8 encoding.');
        }

        if (str_starts_with($text, "\xEF\xBB\xBF")) {
            $text = substr($text, 3);
        }

        $rows = [];
        $row = [];
        $field = '';

        // 0 = field start
        // 1 = unquoted field
        // 2 = quoted field
        // 3 = closing quote

        $state = 0;

        $finishrow = static function() use (
            &$rows,
            &$row,
            &$field,
            &$state
        ): void {

            $row[] = $field;

            $nonempty = array_filter(
                $row,
                static fn($value) => trim($value) !== ''
            );

            if ($nonempty) {

                $rows[] = $row;

                if (count($rows) > config::MAX_ROWS + 1) {
                    access::fail(
                        'A maximum of 200 CSV records is permitted.'
                    );
                }
            }

            $row = [];
            $field = '';
            $state = 0;
        };

        $length = strlen($text);

        for ($i = 0; $i < $length; $i++) {

            $char = $text[$i];

            // Inside a quoted field.
            if ($state === 2) {

                if ($char === '"') {
                    $state = 3;
                } else {
                    $field .= $char;
                }

                continue;
            }

            // Escaped quote inside a quoted field.
            if ($state === 3 && $char === '"') {

                $field .= '"';

                $state = 2;

                continue;
            }

            // Field separator.
            if ($char === ',') {

                $row[] = $field;

                $field = '';

                $state = 0;

                continue;
            }

            // End of a CSV record.
            if ($char === "\n" || $char === "\r") {

                if (
                    $char === "\r"
                    && ($text[$i + 1] ?? '') === "\n"
                ) {
                    $i++;
                }

                $finishrow();

                continue;
            }

            // Opening quote.
            if ($char === '"') {

                if ($state !== 0) {
                    access::fail('Invalid quote in CSV file.');
                }

                $state = 2;

                continue;
            }

            if ($state === 3) {
                access::fail(
                    'Unexpected characters after a quoted CSV field.'
                );
            }

            $field .= $char;

            $state = 1;
        }

        if ($state === 2) {
            access::fail('The CSV contains an unclosed quoted field.');
        }

        $finishrow();

        if (!$rows) {
            access::fail('The CSV contains no records.');
        }

        $header = array_map(
            static fn($value) => strtolower(trim($value)),
            array_shift($rows)
        );

        $required = [
            'categoryid',
            'fullname',
            'overview',
        ];

        if (
            count($header) !== 3
            || array_diff($required, $header)
        ) {
            access::fail(
                'CSV headers must be categoryid,fullname,overview.'
            );
        }

        if (!$rows) {
            access::fail('The CSV contains no course records.');
        }

        $categorycolumn = array_search('categoryid', $header);
        $namecolumn = array_search('fullname', $header);
        $overviewcolumn = array_search('overview', $header);

        $records = [];

        foreach ($rows as $index => $row) {

            $records[] = [
                'row' => $index + 1,

                'categoryid' => trim(
                    $row[$categorycolumn] ?? ''
                ),

                'fullname' => trim(
                    $row[$namecolumn] ?? ''
                ),

                'overview' => trim(str_replace(
                    ["\r\n", "\r"],
                    "\n",
                    $row[$overviewcolumn] ?? ''
                )),

                'malformed' => count($row) !== 3,
            ];
        }

        return $records;
    }

    /**
     * Extract archive entries to private request-local files.
     *
     * Never extract using the user-provided filename.
     */
    private static function read_zip(string $path): array {

        if (!class_exists(\ZipArchive::class)) {
            access::fail('PHP ZIP support is unavailable.');
        }

        $zip = new \ZipArchive();

        if ($zip->open($path, \ZipArchive::RDONLY) !== true) {
            access::fail('The ZIP file is invalid or corrupted.');
        }

        try {

            if ($zip->numFiles < 1) {
                access::fail('The ZIP file is empty.');
            }

            if ($zip->numFiles > config::MAX_IMAGES) {
                access::fail(
                    'The ZIP may contain a maximum of 200 images.'
                );
            }

            $entries = [];
            $names = [];
            $declaredtotal = 0;

            // Validate archive metadata first.

            for ($index = 0; $index < $zip->numFiles; $index++) {

                $stat = $zip->statIndex($index);

                if (!$stat) {
                    access::fail('Invalid ZIP entry.');
                }

                $name = catalogue::normalize($stat['name']);

                if (
                    !mb_check_encoding($name, 'UTF-8')
                    || !self::safe_filename($name)
                ) {

                    access::fail(
                        'Unsafe or nested ZIP entry: ' . $name
                        . '. Place all PNG images directly inside the ZIP.'
                    );
                }

                if (!str_ends_with(strtolower($name), '.png')) {
                    access::fail(
                        'Unexpected ZIP file: ' . $name
                        . '. Only PNG images are permitted.'
                    );
                }

                if (!empty($stat['encryption_method'])) {
                    access::fail('Encrypted ZIP files are not supported.');
                }

                // Reject symbolic links, if recorded as Unix entries.
                $opsys = 0;
                $attributes = 0;

                if (
                    $zip->getExternalAttributesIndex(
                        $index,
                        $opsys,
                        $attributes
                    )
                    && $opsys === \ZipArchive::OPSYS_UNIX
                    && (($attributes >> 16) & 0170000) === 0120000
                ) {
                    access::fail('Symbolic links are not allowed in ZIP files.');
                }

                $key = \core_text::strtolower($name);

                if (isset($names[$key])) {
                    access::fail(
                        'Duplicate image filename: ' . $name
                    );
                }

                $names[$key] = true;

                $size = (int) $stat['size'];

                if ($size < 0 || $size > config::MAX_IMAGE) {
                    access::fail(
                        $name . ' exceeds the 5 MB image limit.'
                    );
                }

                $declaredtotal += $size;

                if ($declaredtotal > config::MAX_EXTRACTED) {
                    access::fail(
                        'The ZIP exceeds the 100 MB extracted size limit.'
                    );
                }

                $entries[] = [
                    'index' => $index,
                    'name' => $name,
                    'size' => $size,
                    'crc' => (int) $stat['crc'],
                ];
            }

            // LearningPlex automatically cleans its request directory.
            $directory = make_request_directory();

            $images = [];

            $actualtotal = 0;

            foreach ($entries as $entry) {

                $stream = $zip->getStreamIndex($entry['index']);

                if (!$stream) {
                    access::fail(
                        'Unable to read ZIP image: ' . $entry['name']
                    );
                }

                $tempfile = tempnam($directory, 'png_');

                if ($tempfile === false) {
                    fclose($stream);
                    access::fail('Unable to create a temporary image file.');
                }

                $output = fopen($tempfile, 'wb');

                if (!$output) {
                    fclose($stream);
                    access::fail('Unable to write a temporary image file.');
                }

                $actualsize = 0;

                $checksum = hash_init('crc32b');

                try {

                    while (!feof($stream)) {

                        $chunk = fread($stream, 65536);

                        if (
                            $chunk === false
                            || ($chunk === '' && !feof($stream))
                        ) {
                            access::fail('Unable to decompress ZIP image.');
                        }

                        $length = strlen($chunk);

                        $actualsize += $length;
                        $actualtotal += $length;

                        if (
                            $actualsize > config::MAX_IMAGE
                            || $actualtotal > config::MAX_EXTRACTED
                        ) {
                            access::fail(
                                'ZIP extraction size limit exceeded.'
                            );
                        }

                        hash_update($checksum, $chunk);

                        if (
                            $length > 0
                            && fwrite($output, $chunk) !== $length
                        ) {
                            access::fail('Unable to save extracted image.');
                        }
                    }

                } finally {

                    fclose($output);

                    fclose($stream);
                }

                $actualcrc = hash_final($checksum);

                $expectedcrc = sprintf(
                    '%08x',
                    $entry['crc'] & 0xffffffff
                );

                if (
                    $actualsize !== $entry['size']
                    || strtolower($actualcrc) !== strtolower($expectedcrc)
                ) {
                    access::fail(
                        'ZIP data or checksum mismatch: '
                        . $entry['name']
                    );
                }

                $error = '';

                try {

                    images::validate_png($tempfile);

                } catch (\Throwable $exception) {

                    $error = access::safe_message($exception);
                }

                $images[$entry['name']] = [
                    'path' => $tempfile,
                    'error' => $error,
                ];
            }

            return $images;

        } finally {
            $zip->close();
        }
    }

    /**
     * Compare CSV-required images and ZIP images
     * in both directions.
     */
    private static function imagecheck(
        array $rows,
        array $images
    ): array {

        $expected = [];
        $emptynames = 0;

        foreach ($rows as $row) {

            if ($row['fullname'] === '') {
                $emptynames++;
                continue;
            }

            $expected[self::image_name($row['fullname'])] = true;
        }

        $missing = [];
        $unused = [];
        $invalid = [];
        $matched = 0;
        $valid = 0;

        foreach (array_keys($expected) as $name) {

            if (!isset($images[$name])) {

                $missing[] = $name;

                continue;
            }

            $matched++;

            if ($images[$name]['error'] === '') {
                $valid++;
            }
        }

        foreach ($images as $name => $image) {

            if (!isset($expected[$name])) {
                $unused[] = $name;
            }

            if ($image['error'] !== '') {

                $invalid[] = [
                    'name' => $name,
                    'message' => $image['error'],
                    'required' => isset($expected[$name]),
                ];
            }
        }

        return [
            'csvrecords' => count($rows),
            'expectedimages' => count($expected),
            'zipimages' => count($images),
            'matched' => $matched,
            'valid' => $valid,
            'missing' => count($missing),
            'unused' => count($unused),
            'invalid' => count($invalid),
            'emptynames' => $emptynames,
            'missingimages' => $missing,
            'unusedimages' => $unused,
            'invalidimages' => $invalid,
            'perfectmatch' =>
                count($expected) > 0
                && $emptynames === 0
                && !$missing
                && !$unused
                && !$invalid,
        ];
    }

    private static function public_row(array $row): array {

        // Never return private filesystem paths to React.
        unset($row['imagepath']);

        return $row;
    }

    private static function prepare(
        string $csvpath,
        string $zippath
    ): array {

        $csvrows = self::parse_csv($csvpath);

        $images = self::read_zip($zippath);

        $references = academic::reference()['categories'];

        $categories = array_column(
            $references,
            null,
            'categoryid'
        );

        $occurrences = [];

        foreach ($csvrows as $row) {

            $key = self::key(
                (int) $row['categoryid'],
                $row['fullname']
            );

            $occurrences[$key] =
                ($occurrences[$key] ?? 0) + 1;
        }

        $records = [];

        foreach ($csvrows as $row) {

            $categoryid = (int) $row['categoryid'];

            $category = $categories[$categoryid] ?? null;

            $filename = self::image_name($row['fullname']);

            $image = $images[$filename] ?? null;

            $overviewerror = '';

            try {

                catalogue::overview($row['overview']);

            } catch (\Throwable $exception) {

                $overviewerror = access::safe_message($exception);
            }

            $record = [
                'row' => $row['row'],

                'categoryid' => $row['categoryid'],

                'categorypath' => $category['path'] ?? '',

                'yearid' => $category['yearid'] ?? null,

                'semesterid' => $category['semesterid'] ?? null,

                'fullname' => $row['fullname'],

                'overview' => $row['overview'],

                'overviewstatus' =>
                    $overviewerror === '' ? 'Valid' : 'Invalid',

                'overviewerror' => $overviewerror,

                'imagename' => $filename,

                'imagestatus' => !$image
                    ? 'Missing'
                    : ($image['error'] !== '' ? 'Invalid' : 'Found'),

                'status' => 'ready',

                'message' => 'Ready to import',

                'imagepath' => $image['path'] ?? null,
            ];

            $key = self::key(
                $categoryid,
                $row['fullname']
            );

            $error = '';

            if ($row['malformed']) {

                $error = 'Incorrect number of CSV columns.';

            } else if (
                !preg_match('/^[1-9]\d*$/D', $row['categoryid'])
                || (string) $categoryid !== $row['categoryid']
                || !$category
            ) {

                $error = 'Invalid or unavailable LearningPlex category ID.';

            } else if (!$category['cataloguewritable']) {
                $error = 'This academic year is read-only. Bulk import is not permitted.';
            } else {

                try {

                    catalogue::fullname($row['fullname']);

                } catch (\Throwable $exception) {

                    $error = access::safe_message($exception);
                }

                if ($error === '' && !self::safe_filename($filename)) {

                    $error = 'Course name cannot be used as a PNG filename.';

                } else if ($error === '' && $overviewerror !== '') {

                    $error = $overviewerror;
                }
            }

            if ($error !== '') {

                $record['status'] = 'invalid';

                $record['message'] = $error;

            } else if (catalogue::duplicate(
                $categoryid,
                $row['fullname']
            )) {

                $record['status'] = 'duplicate';

                $record['message'] =
                    'Course already exists in this category, '
                    . 'including archived courses.';

            } else if ($occurrences[$key] > 1) {

                $record['status'] = 'duplicate';

                $record['message'] =
                    'Repeated course and category in the CSV.';

            } else if (!$image) {

                $record['status'] = 'invalid';

                $record['message'] =
                    'Missing image: ' . $filename;

            } else if ($image['error'] !== '') {

                $record['status'] = 'invalid';

                $record['message'] = $image['error'];
            }

            $records[] = $record;
        }

        $imagecheck = self::imagecheck($csvrows, $images);

        $warnings = array_map(
            static fn($name) => 'Unused image: ' . $name,
            $imagecheck['unusedimages']
        );

        foreach ($imagecheck['invalidimages'] as $image) {

            if (!$image['required']) {

                $warnings[] =
                    'Invalid unused image: ' . $image['name'];
            }
        }

        return [
            'records' => $records,
            'imagecheck' => $imagecheck,
            'warnings' => $warnings,
        ];
    }

    private static function validation_summary(array $rows): array {

        $summary = [
            'total' => count($rows),
            'ready' => 0,
            'duplicate' => 0,
            'invalid' => 0,
            'invalidoverviews' => 0,
        ];

        foreach ($rows as $row) {

            $summary[$row['status']]++;

            if ($row['overviewstatus'] === 'Invalid') {
                $summary['invalidoverviews']++;
            }
        }

        return $summary;
    }

    public static function validate(
        string $csvpath,
        string $zippath
    ): array {

        $data = self::prepare($csvpath, $zippath);

        return [
            'rows' => array_map(
                [self::class, 'public_row'],
                $data['records']
            ),

            'summary' => self::validation_summary(
                $data['records']
            ),

            'imagecheck' => $data['imagecheck'],

            'warnings' => $data['warnings'],
        ];
    }

    public static function run(
        string $csvpath,
        string $zippath,
        array $rowids,
        string $publicslug
    ): array {

        if (!$rowids || count($rowids) > config::MAX_ROWS) {
            access::fail('No valid records were approved for import.');
        }

        foreach ($rowids as $rowid) {

            if (!is_int($rowid) || $rowid < 1) {
                access::fail('Invalid approved record number.');
            }
        }

        $approved = array_fill_keys($rowids, true);

        // Revalidate the original files before saving.

        $data = self::prepare($csvpath, $zippath);

        $results = [];

        $summary = [
            'total' => count($data['records']),
            'imported' => 0,
            'skipped' => 0,
            'failed' => 0,
        ];

        foreach ($data['records'] as $record) {

            $row = self::public_row($record);

            if (
                $record['status'] !== 'ready'
                || !isset($approved[$record['row']])
            ) {

                $row['status'] = 'skipped';

                if ($record['status'] === 'ready') {
                    $row['message'] = 'Not approved for import.';
                }

            } else {

                try {

                    // Use the same creation service as
                    // the single Create Course page.

                    $response = catalogue::save(
                        0,
                        (int) $record['yearid'],
                        (int) $record['semesterid'],
                        (int) $record['categoryid'],
                        $record['fullname'],
                        $record['overview'],
                        $record['imagepath'],
                        $publicslug
                    );

                    $row['catalogueid'] =
                        $response['course']['id'];

                    $row['status'] = 'imported';

                    $row['message'] =
                        'Course catalogue entry created successfully.';

                } catch (\Throwable $exception) {

                    $row['status'] = 'failed';

                    $row['message'] =
                        access::safe_message($exception);
                }
            }

            $summary[$row['status']]++;

            $results[] = $row;
        }

        return [
            'rows' => $results,
            'summary' => $summary,
            'imagecheck' => $data['imagecheck'],
            'warnings' => $data['warnings'],
        ];
    }
}
