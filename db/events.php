<?php

defined('MOODLE_INTERNAL') || die();

$observers = [

    // ==============================================
    // ACTUAL COURSE DELETION
    // ==============================================
    //
    // Remove instructor relationships when an actual
    // LMS course is manually deleted.
    //
    // Retain the Course Catalogue entry.

    [
        'eventname' =>
            '\\core\\event\\course_deleted',

        'callback' =>
            '\\local_facultymanager\\local\\lifecycle::course_deleted',
    ],


    // ==============================================
    // NATIVE ENROLMENT DELETION
    // ==============================================
    //
    // Clean up the role originally granted
    // and tracked by this plugin.

    [
        'eventname' =>
            '\\core\\event\\user_enrolment_deleted',

        'callback' =>
            '\\local_facultymanager\\local\\enrolment_observer::changed',
    ],


    // ==============================================
    // NATIVE ENROLMENT UPDATE
    // ==============================================
    //
    // Retain existing ownership cleanup behaviour.

    [
        'eventname' =>
            '\\core\\event\\user_enrolment_updated',

        'callback' =>
            '\\local_facultymanager\\local\\enrolment_observer::changed',
    ],

];


// ==================================================
// AUTOMATIC ENROLMENT SYNCHRONIZATION
// ==================================================
//
// When an instructor is manually enrolled,
// or an existing enrolment is updated,
// queue synchronization with the Course Catalogue.
//
// Process after the enrolment transaction commits.

foreach ([
    'user_enrolment_created',
    'user_enrolment_updated',
] as $event) {

    $observers[] = [

        'eventname' =>
            '\\core\\event\\' . $event,

        'callback' =>
            '\\local_facultymanager\\local\\enrolment_sync::queue',

        'internal' =>
            false,

    ];
}