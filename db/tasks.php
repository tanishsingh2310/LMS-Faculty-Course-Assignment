<?php

defined('MOODLE_INTERNAL') || die();

$tasks = [

    // Existing academic-year rollover.

    [
        'classname' =>
            '\local_facultymanager\task\rollover_task',

        'blocking' => 0,

        'minute' => '*/5',

        'hour' => '*',

        'day' => '*',

        'month' => '*',

        'dayofweek' => '*',
    ],


    // Automatic instructor synchronization.

    [
        'classname' =>
            '\local_facultymanager\task\reconcile_enrolments_task',

        'minute' => '*/15',

        'hour' => '*',

        'day' => '*',

        'month' => '*',

        'dayofweek' => '*',
    ],

];