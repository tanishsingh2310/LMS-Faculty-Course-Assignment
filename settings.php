<?php

defined('MOODLE_INTERNAL') || die();

if ($hassiteconfig) {

    $component = 'local_facultymanager';

    $settings = new admin_settingpage(
        $component,
        get_string('settingsheading', $component)
    );

    $ADMIN->add('localplugins', $settings);

    if ($ADMIN->fulltree) {

        // Academic configuration.

        $settings->add(new admin_setting_heading(
            $component . '/academicheading',
            get_string('academicheading', $component),
            ''
        ));

        $settings->add(new admin_setting_configtext(
            $component . '/yearprefix',
            get_string('yearprefix', $component),
            get_string('yearprefix_desc', $component),
            'Academic Year',
            PARAM_TEXT
        ));

        foreach ([
            'oddsemester' => 'Odd Sem',
            'evensemester' => 'Even Sem',
        ] as $key => $default) {

            $settings->add(new admin_setting_configtext(
                $component . '/' . $key,
                get_string($key, $component),
                get_string('semester_desc', $component),
                $default,
                PARAM_TEXT
            ));
        }

        // Current academic year.

        $settings->add(
            new \local_facultymanager\admin\current_year_setting()
        );

        // Current semester.

        $settings->add(
            new \local_facultymanager\admin\current_semester_setting()
        );

        // Fixed institutional roles.

        $lines = [];

        foreach (
            \local_facultymanager\local\config::TYPES
            as $type
        ) {

            $shortname =
                \local_facultymanager\local\config::ROLE_SHORTNAMES[$type];

            $system =
                \local_facultymanager\local\config::role(
                    $type,
                    false,
                    false
                );

            $course =
                \local_facultymanager\local\config::role(
                    $type,
                    true,
                    false
                );

            $lines[] = \html_writer::tag(
                'li',
                s(get_string(
                    'fixedrole_status',
                    $component,
                    (object) [
                        'role' => $shortname,

                        'system' => get_string(
                            $system
                                ? 'fixedrole_ready'
                                : 'fixedrole_missing',
                            $component
                        ),

                        'course' => get_string(
                            $course
                                ? 'fixedrole_ready'
                                : 'fixedrole_missing',
                            $component
                        ),
                    ]
                ))
            );
        }

        $settings->add(new admin_setting_heading(
            $component . '/fixedroles',

            get_string('fixedroles', $component),

            s(get_string('fixedroles_desc', $component))

            . \html_writer::tag(
                'ul',
                implode('', $lines)
            )
        ));
    }
}