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

        $systemroles = [
            0 => get_string('choose', $component),
        ];

        $courseroles = $systemroles;

        foreach (get_all_roles() as $role) {

            $levels = array_map(
                'intval',
                get_role_contextlevels($role->id)
            );

            $label = role_get_name($role)
                . ' (' . $role->shortname . ')';

            if (in_array(CONTEXT_SYSTEM, $levels, true)) {
                $systemroles[$role->id] = $label;
            }

            if (in_array(CONTEXT_COURSE, $levels, true)) {
                $courseroles[$role->id] = $label;
            }
        }

        // Staff system roles.

        $settings->add(new admin_setting_heading(
            $component . '/systemheading',
            get_string('systemroles', $component),
            get_string('systemroles_desc', $component)
        ));

        foreach (['visiting', 'lab', 'teaching'] as $type) {

            $key = $type . 'systemrole';

            $settings->add(new admin_setting_configselect(
                $component . '/' . $key,
                get_string($key, $component),
                get_string('role_desc', $component),
                0,
                $systemroles
            ));
        }

        // Instructor enrolment roles.

        $settings->add(new admin_setting_heading(
            $component . '/courseheading',
            get_string('courseroles', $component),
            get_string('courseroles_desc', $component)
        ));

        foreach (['visiting', 'lab', 'teaching'] as $type) {

            $key = $type . 'courserole';

            $settings->add(new admin_setting_configselect(
                $component . '/' . $key,
                get_string($key, $component),
                get_string('role_desc', $component),
                0,
                $courseroles
            ));
        }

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

        // The native setting delegates to the transactional rollover service.
        $settings->add(new \local_facultymanager\admin\current_year_setting());
    }
}
