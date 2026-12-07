<?php

defined('MOODLE_INTERNAL') || die();

$observers = [
    [
        'eventname' => '\core\event\course_deleted',
        'callback' => '\local_facultymanager\local\lifecycle::course_deleted',
    ],
    [
        'eventname' => '\\core\\event\\user_enrolment_deleted',
        'callback' => '\\local_facultymanager\\local\\enrolment_observer::changed',
    ],
    [
        'eventname' => '\\core\\event\\user_enrolment_updated',
        'callback' => '\\local_facultymanager\\local\\enrolment_observer::changed',
    ],
];
