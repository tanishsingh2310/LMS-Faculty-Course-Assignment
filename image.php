<?php

require_once(__DIR__ . '/../../config.php');

require_once($CFG->libdir . '/filelib.php');

use local_facultymanager\local\access;
use local_facultymanager\local\catalogue;
use local_facultymanager\local\images;

$id = required_param('id', PARAM_INT);

$publicslug = required_param(
    'pageslug',
    PARAM_ALPHANUMEXT
);

access::require_page($publicslug);

if (!$DB->record_exists(
    catalogue::TABLE,
    ['id' => $id]
)) {
    send_file_not_found();
}

$file = images::get($id);

if (
    !$file
    || $file->is_directory()
    || $file->get_mimetype() !== 'image/png'
) {
    send_file_not_found();
}

header('X-Content-Type-Options: nosniff');

send_stored_file(
    $file,
    0,
    0,
    false,
    [
        'cacheability' => 'private',
    ]
);

exit;