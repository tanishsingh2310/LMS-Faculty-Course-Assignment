<?php

defined('MOODLE_INTERNAL') || die();

$capabilities = [

    'local/facultymanager:manage' => [
        'riskbitmask' =>
            RISK_PERSONAL | RISK_DATALOSS | RISK_SPAM,

        'captype' => 'write',

        'contextlevel' => CONTEXT_SYSTEM,

        'archetypes' => [],
    ],

];