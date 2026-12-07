<?php

namespace local_facultymanager\admin;

defined('MOODLE_INTERNAL') || die();

use local_facultymanager\local\academic;
use local_facultymanager\local\access;
use local_facultymanager\local\config;
use local_facultymanager\local\rollover;


final class current_semester_setting
    extends \admin_setting_configselect {

    public function __construct() {

        parent::__construct(

            config::COMPONENT . '/currentsemester',

            get_string(
                'currentsemester',
                config::COMPONENT
            ),

            get_string(
                'currentsemester_desc',
                config::COMPONENT
            ),

            null,

            static function(): array {

                $choices = [
                    0 => get_string(
                        'semesternotconfigured',
                        config::COMPONENT
                    )
                ];

                if (!self::schema_ready()) {
                    return $choices;
                }

                try {

                    return $choices
                        + academic::semester_choices(
                            academic::years()
                        );

                } catch (\Throwable $error) {

                    return $choices;
                }
            }
        );
    }


    // Protect initial installation.

    private static function schema_ready(): bool {

        global $DB;

        $manager = $DB->get_manager();

        return $manager->table_exists(rollover::RUN)
            && $manager->table_exists(rollover::ITEM);
    }


    // Return the current valid semester selection.

    public function get_setting() {

        if (!self::schema_ready()) {
            return '0';
        }

        try {

            return (string)
                academic::years()['currentsemesterid'];

        } catch (\Throwable $error) {

            return '0';
        }
    }


    // Validate and save the semester selection.

    public function write_setting($data) {

        if (
            (!is_string($data) && !is_int($data))

            || !preg_match(
                '/^(0|[1-9][0-9]*)$/D',
                (string)$data
            )

            || (string)(int)$data !== (string)$data
        ) {

            return get_string(
                'semesterselectioninvalid',
                config::COMPONENT
            );
        }


        $id = (int)$data;


        if (!self::schema_ready()) {

            return $id === 0
                ? ''
                : get_string(
                    'yearsettingsnotready',
                    config::COMPONENT
                );
        }


        // Only site administrators can change
        // the institution's current semester.

        if (!is_siteadmin()) {

            return get_string(
                'semesterselectioninvalid',
                config::COMPONENT
            );
        }


        try {

            $lock = access::lock();

            try {

                $choices = academic::semester_choices(
                    academic::years()
                );

                $saved = (int)config::get(
                    'currentsemester',
                    0
                );


                // A previous semester may become invalid
                // after changing the current academic year.

                if ($id && !isset($choices[$id])) {

                    if ($id !== $saved) {

                        return get_string(
                            'semesterselectioninvalid',
                            config::COMPONENT
                        );
                    }

                    $id = 0;
                }


                // No change is necessary.

                if ($id === $saved) {
                    return '';
                }


                return $this->config_write(
                    $this->name,
                    (string)$id
                )
                    ? ''
                    : get_string(
                        'errorsetting',
                        'admin'
                    );

            } finally {

                $lock->release();
            }

        } catch (\Throwable $error) {

            return access::safe_message($error);
        }
    }
}