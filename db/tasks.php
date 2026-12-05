<?php
defined('MOODLE_INTERNAL') || die();
$tasks = [[
    'classname' => '\local_facultymanager\task\rollover_task',
    'blocking' => 0,
    'minute' => '*/5',
    'hour' => '*',
    'day' => '*',
    'month' => '*',
    'dayofweek' => '*',
]];
