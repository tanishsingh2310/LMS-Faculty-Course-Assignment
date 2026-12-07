<?php

defined('MOODLE_INTERNAL') || die();

$plugin->component = 'local_facultymanager';

$plugin->version = 2026120700;

$plugin->requires = 2026042000;

$plugin->dependencies = [
    'local_custompages' => 2026102500
];

$plugin->maturity = MATURITY_ALPHA;

$plugin->release = '0.5.0-alpha';
