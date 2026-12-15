<?php

define('AJAX_SCRIPT', true);

require_once(__DIR__ . '/../../config.php');

use local_facultymanager\local\access;
use local_facultymanager\local\config;
use local_facultymanager\local\academic;
use local_facultymanager\local\staff;
use local_facultymanager\local\staff_listing;
use local_facultymanager\local\lifecycle;
use local_facultymanager\local\images;
use local_facultymanager\local\catalogue;
use local_facultymanager\local\assignment;
use local_facultymanager\local\importer;
use local_facultymanager\local\migration;
use local_facultymanager\local\rollover;
use local_facultymanager\local\catalogue_copy;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');


function fm_response(
    int $status,
    array $payload
): never {

    http_response_code($status);

    echo json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE
        | JSON_INVALID_UTF8_SUBSTITUTE
    );

    exit;
}


function fm_int(
    array $params,
    string $key,
    int $minimum = 1,
    ?int $default = null
): int {

    if (!array_key_exists($key, $params)) {

        if ($default !== null) {
            return $default;
        }

        access::fail('Missing parameter: ' . $key);
    }

    $value = $params[$key];

    if (!is_int($value) || $value < $minimum) {

        access::fail('Invalid parameter: ' . $key);
    }

    return $value;
}


function fm_string(
    array $params,
    string $key,
    int $maxlength,
    ?string $default = null
): string {

    if (!array_key_exists($key, $params)) {

        if ($default !== null) {
            return $default;
        }

        access::fail('Missing parameter: ' . $key);
    }

    $value = $params[$key];

    if (
        !is_string($value)
        || \core_text::strlen($value) > $maxlength
    ) {

        access::fail(
            'Invalid text parameter: ' . $key
        );
    }

    return $value;
}


function fm_bool(
    array $params,
    string $key,
    ?bool $default = null
): bool {

    if (!array_key_exists($key, $params)) {

        if ($default !== null) {
            return $default;
        }

        access::fail('Missing parameter: ' . $key);
    }

    $value = $params[$key];

    if (!is_bool($value)) {

        access::fail(
            'Invalid boolean parameter: ' . $key
        );
    }

    return $value;
}


function fm_array(
    array $params,
    string $key
): array {

    $value = $params[$key] ?? null;

    if (
        !is_array($value)
        || !array_is_list($value)
    ) {

        access::fail(
            'Invalid selection: ' . $key
        );
    }

    return $value;
}


try {

    if (
        ($_SERVER['REQUEST_METHOD'] ?? '')
        !== 'POST'
    ) {

        header('Allow: POST');

        fm_response(405, [
            'success' => false,
            'message' => 'POST requests are required.',
        ]);
    }

    require_login(null, false);

    if (
        empty($_POST)
        && !empty($_SERVER['CONTENT_LENGTH'])
    ) {

        fm_response(413, [
            'success' => false,
            'message' =>
                'The request could not be uploaded. '
                . 'Check PHP post_max_size and server upload limits.',
        ]);
    }

    require_sesskey();

    $action = required_param(
        'action',
        PARAM_ALPHANUMEXT
    );

    $publicslug = required_param(
        'pageslug',
        PARAM_ALPHANUMEXT
    );

    access::require_page($publicslug);

    $rawparams = optional_param(
        'params',
        '{}',
        PARAM_RAW
    );

    if (strlen($rawparams) > 131072) {

        access::fail(
            'Request parameters are too large.'
        );
    }

    $params = json_decode(
        $rawparams,
        true,
        32,
        JSON_THROW_ON_ERROR
    );

    if (
        !is_array($params)
        || ($params && array_is_list($params))
    ) {

        access::fail(
            'Invalid request structure.'
        );
    }


    switch ($action) {

        // ==========================================
        // DASHBOARD
        // ==========================================

        case 'dashboard':

            $data = [
                'counts' => [
                    'visiting' => staff::count('visiting'),
                    'lab' => staff::count('lab'),
                    'teaching' => staff::count('teaching'),
                    'courses' => catalogue::count_active(),
                ],
            ];

            break;


        // ==========================================
        // FACULTY DIRECTORY
        // ==========================================

        case 'staff':

            $data = staff_listing::run($params);

            break;


        case 'staffdetails':

            $data = staff::details(
                fm_string($params, 'type', 20),
                fm_int($params, 'userid')
            );

            break;


        // ==========================================
        // ACADEMIC INFORMATION
        // ==========================================

        case 'academic':

            $data = academic::years();

            break;


        case 'categories':

            $data = academic::options(
                fm_int($params, 'yearid'),
                fm_int($params, 'semesterid')
            );

            break;


        // ==========================================
        // COURSE CATALOGUE
        // ==========================================

        case 'catalogue':

            $data = catalogue::tree(

                fm_int($params, 'yearid'),

                fm_int($params, 'semesterid'),

                fm_bool(
                    $params,
                    'includearchived',
                    false
                ),

                $publicslug
            );

            break;


        case 'cataloguecourse':

            $data = catalogue::details(
                fm_int($params, 'id'),
                $publicslug
            );

            break;


        case 'savecatalogue':

            $image = images::upload(
                'image',
                '.png',
                config::MAX_IMAGE,
                false
            );

            $data = catalogue::save(

                fm_int($params, 'id', 0, 0),

                fm_int($params, 'yearid'),

                fm_int($params, 'semesterid'),

                fm_int($params, 'categoryid'),

                fm_string($params, 'fullname', 254),

                fm_string(
                    $params,
                    'overview',
                    config::MAX_OVERVIEW
                ),

                $image,

                $publicslug
            );

            break;


        case 'deletecatalogue':

            $data = catalogue::delete(
                fm_int($params, 'id')
            );

            break;


        case 'setcatalogueactive':

            $data = catalogue::set_active(

                fm_int($params, 'id'),

                fm_bool($params, 'active'),

                $publicslug
            );

            break;


        // ==========================================
        // INSTRUCTOR RELATIONSHIPS
        // ==========================================

        case 'unassigncourse':

            $data = lifecycle::unassign(
                fm_int($params, 'assignmentid')
            );

            break;


        case 'catalogueinstructors':

            $data = catalogue::instructors(
                fm_int($params, 'id'),
                $publicslug
            );

            break;


        case 'coursetree':

            $data = catalogue::assignment_tree(

                fm_string($params, 'type', 20),

                fm_int($params, 'userid'),

                fm_int($params, 'yearid'),

                fm_int($params, 'semesterid'),

                $publicslug
            );

            break;


        case 'assigncourses':

            $data = assignment::run(

                fm_string($params, 'type', 20),

                fm_int($params, 'userid'),

                fm_int($params, 'yearid'),

                fm_int($params, 'semesterid'),

                fm_array($params, 'catalogueids')
            );

            break;


        // ==========================================
        // MANUAL COURSE COPY
        // ==========================================

        case 'cataloguecopypreview':

            $data = catalogue_copy::preview(

                fm_int($params, 'sourceyear'),

                fm_int($params, 'sourcesemester'),

                fm_int($params, 'targetyear'),

                fm_int($params, 'targetsemester'),

                fm_array($params, 'mappings')
            );

            break;


        case 'cataloguecopy':

            $data = catalogue_copy::run(

                fm_int($params, 'sourceyear'),

                fm_int($params, 'sourcesemester'),

                fm_int($params, 'targetyear'),

                fm_int($params, 'targetsemester'),

                fm_array($params, 'rows')
            );

            break;


        // ==========================================
        // AUTOMATIC ACADEMIC YEAR ROLLOVER
        // ==========================================

        case 'rolloverstatus':

            $data = rollover::status();

            break;


        case 'rolloverprocess':

            $data = rollover::run_now();

            break;


        case 'rolloverretry':

            $data = rollover::retry(
                fm_int($params, 'runid')
            );

            break;


        // ==========================================
        // EXISTING LMS COURSE MIGRATION
        // ==========================================

        case 'existingcourses':

            $data = migration::preview(

                fm_int($params, 'yearid'),

                fm_int($params, 'semesterid'),

                fm_int($params, 'categoryid', 0, 0)
            );

            break;


        case 'existingimport':

            $data = migration::run(

                fm_int($params, 'yearid'),

                fm_int($params, 'semesterid'),

                fm_int($params, 'categoryid'),

                fm_string($params, 'namekey', 64),

                fm_string($params, 'fingerprint', 64),

                fm_string(
                    $params,
                    'overview',
                    config::MAX_OVERVIEW,
                    ''
                ),

                fm_int($params, 'imageid', 0, 0),

                images::upload(
                    'image',
                    '.png',
                    config::MAX_IMAGE,
                    false
                ),

                fm_bool($params, 'reviewed', false)
            );

            break;


        // ==========================================
        // BULK COURSE UPLOAD
        // ==========================================

        case 'bulkcategories':

            $data = academic::reference();

            break;


        case 'bulkvalidate':

        case 'bulkimport':

            $csv = images::upload(
                'csv',
                '.csv',
                config::MAX_CSV
            );

            $zip = images::upload(
                'zip',
                '.zip',
                config::MAX_ZIP
            );

            if ($action === 'bulkvalidate') {

                $data = importer::validate(
                    $csv,
                    $zip
                );

            } else {

                $data = importer::run(

                    $csv,

                    $zip,

                    fm_array($params, 'rowids'),

                    $publicslug
                );
            }

            break;


        default:

            access::fail(
                'Unsupported Faculty & Course Assignment API action.'
            );
    }


    fm_response(200, [

        'success' => true,

        'data' => $data,

    ]);


} catch (\required_capability_exception $error) {

    fm_response(403, [

        'success' => false,

        'message' =>
            'You do not have the required LearningPlex permission.',

    ]);


} catch (\JsonException $error) {

    fm_response(400, [

        'success' => false,

        'message' =>
            'Invalid JSON request parameters.',

    ]);


} catch (\moodle_exception $error) {

    if ($error->errorcode === 'invalidsesskey') {

        fm_response(403, [

            'success' => false,

            'message' =>
                'Your session has expired. Reload the LMS page.',

        ]);
    }

    if ($error->errorcode === 'pageunavailable') {

        fm_response(403, [

            'success' => false,

            'message' => get_string(
                'pageunavailable',
                config::COMPONENT
            ),

        ]);
    }

    if (

        $error->module === config::COMPONENT

        && $error->errorcode === 'invalidrequest'

    ) {

        fm_response(400, [

            'success' => false,

            'message' => $error->getMessage(),

        ]);
    }

    fm_response(500, [

        'success' => false,

        'message' => access::safe_message($error),

    ]);


} catch (\Throwable $error) {

    fm_response(500, [

        'success' => false,

        'message' => access::safe_message($error),

    ]);
}