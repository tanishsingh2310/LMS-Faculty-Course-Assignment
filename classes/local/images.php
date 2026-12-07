<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class images {

    public const AREA = 'catalogueimage';

    public const FILENAME = 'image.png';

    public static function upload(
        string $field,
        string $extension,
        int $limit,
        bool $required = true
    ): ?string {

        global $CFG;

        // Enforce the configured LearningPlex site upload limit in addition
        // to this plugin's per-file limit and PHP's request limits.
        $sitelimit = (int) ($CFG->maxbytes ?? 0);
        if ($sitelimit > 0) {
            $limit = min($limit, $sitelimit);
        }

        $file = $_FILES[$field] ?? null;

        if (!$file || ($file['error'] ?? null) === UPLOAD_ERR_NO_FILE) {

            if ($required) {
                access::fail('Select the required ' . $extension . ' file.');
            }

            return null;
        }

        if (
            !is_int($file['error'] ?? null)
            || $file['error'] !== UPLOAD_ERR_OK
            || !is_string($file['tmp_name'] ?? null)
            || !is_string($file['name'] ?? null)
            || !is_uploaded_file($file['tmp_name'])
        ) {
            access::fail(
                'File upload failed. Check LearningPlex and PHP upload limits.'
            );
        }

        if (!str_ends_with(strtolower($file['name']), $extension)) {
            access::fail('Only ' . $extension . ' files are accepted.');
        }

        $size = filesize($file['tmp_name']);

        if ($size === false || $size < 1 || $size > $limit) {
            access::fail(
                'The uploaded file is empty or exceeds the permitted size.'
            );
        }

        return $file['tmp_name'];
    }

    public static function validate_png(string $path): void {

        $size = filesize($path);

        if ($size === false || $size < 1 || $size > config::MAX_IMAGE) {
            access::fail('Image is empty or exceeds 5 MB.');
        }

        $header = file_get_contents($path, false, null, 0, 24);

        if (
            $header === false
            || strlen($header) < 24
            || substr($header, 0, 8) !== "\x89PNG\r\n\x1a\n"
            || substr($header, 8, 8) !== "\x00\x00\x00\x0dIHDR"
        ) {
            access::fail('Invalid PNG image signature or header.');
        }

        $info = @getimagesize($path);

        if (
            !$info
            || $info[2] !== IMAGETYPE_PNG
            || $info[0] < 1
            || $info[1] < 1
            || $info[0] > 8192
            || $info[1] > 8192
            || $info[0] * $info[1] > config::MAX_PIXELS
        ) {
            access::fail(
                'Invalid PNG image or unsupported image dimensions.'
            );
        }

        if (!function_exists('imagecreatefrompng')) {
            access::fail('The PHP GD PNG decoder is unavailable.');
        }

        $decoded = @imagecreatefrompng($path);

        if ($decoded === false) {
            access::fail('The PNG image could not be decoded.');
        }

        unset($decoded);
    }

    public static function get(int $catalogueid) {

        global $CFG;

        require_once($CFG->libdir . '/filelib.php');

        return get_file_storage()->get_file(
            \context_system::instance()->id,
            config::COMPONENT,
            self::AREA,
            $catalogueid,
            '/',
            self::FILENAME
        );
    }

    public static function save(
        int $catalogueid,
        string $path
    ): void {

        global $CFG;

        require_once($CFG->libdir . '/filelib.php');

        self::validate_png($path);

        $contextid = \context_system::instance()->id;

        $fs = get_file_storage();

        $fs->delete_area_files(
            $contextid,
            config::COMPONENT,
            self::AREA,
            $catalogueid
        );

        $fs->create_file_from_pathname(
            [
                'contextid' => $contextid,
                'component' => config::COMPONENT,
                'filearea' => self::AREA,
                'itemid' => $catalogueid,
                'filepath' => '/',
                'filename' => self::FILENAME,
                'userid' => 0,
            ],
            $path
        );
    }

    public static function url(
        \stdClass $course,
        string $publicslug
    ): string {

        if (!self::get((int) $course->id)) {
            return '';
        }

        return (new \moodle_url(
            '/local/facultymanager/image.php',
            [
                'id' => $course->id,
                'pageslug' => $publicslug,
                'v' => $course->timemodified,
            ]
        ))->out(false);
    }

    public static function copy_to_course(
        int $catalogueid,
        int $courseid
    ): void {

        global $CFG;

        require_once($CFG->libdir . '/filelib.php');

        $image = self::get($catalogueid);

        if (!$image) {
            access::fail('The course catalogue entry image is missing.');
        }

        get_file_storage()->create_file_from_storedfile(
            [
                'contextid' => \context_course::instance($courseid)->id,
                'component' => 'course',
                'filearea' => 'overviewfiles',
                'itemid' => 0,
                'filepath' => '/',
                'filename' => 'course.png',
                'userid' => 0,
            ],
            $image
        );
    }
}
