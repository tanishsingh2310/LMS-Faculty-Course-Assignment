<?php
namespace local_facultymanager\admin;

defined('MOODLE_INTERNAL') || die();

use local_facultymanager\local\access;
use local_facultymanager\local\config;
use local_facultymanager\local\rollover;

/** Native settings selector backed by the durable academic-year activation records. */
final class current_year_setting extends \admin_setting_configselect {
    public function __construct() {
        // Null default: the framework must never activate a year while applying defaults.
        parent::__construct(
            config::COMPONENT . '/currentyear',
            get_string('currentyear', config::COMPONENT),
            get_string('currentyear_desc', config::COMPONENT),
            null,
            static function(): array {
                if (!self::schema_ready()) {
                    return [0 => get_string('choose', config::COMPONENT)];
                }
                try {
                    return rollover::setting_choices();
                } catch (\Throwable $error) {
                    // Still allow the administrator to correct the category configuration.
                    $current = rollover::selected_year_id();
                    return [$current => get_string('yearselectionunavailable', config::COMPONENT, $current)];
                }
            }
        );
    }

    private static function schema_ready(): bool {
        global $DB;
        $manager = $DB->get_manager();
        return $manager->table_exists(rollover::RUN) && $manager->table_exists(rollover::ITEM);
    }

    public function get_setting() {
        // An unset selection is an intentional 0, not a missing default to auto-apply.
        return (string)(self::schema_ready() ? rollover::selected_year_id() : 0);
    }

    public function write_setting($data) {
        if ((!is_string($data) && !is_int($data)) || !preg_match('/^(0|[1-9][0-9]*)$/D', (string)$data)
            || (string)(int)$data !== (string)$data) {
            return get_string('yearselectioninvalid', config::COMPONENT);
        }
        if (!self::schema_ready()) {
            return (int)$data === 0 ? '' : get_string('yearsettingsnotready', config::COMPONENT);
        }
        // The native administration form handles authentication and session-key validation.
        // The service also explicitly checks site administrator privileges and year rules.
        try {
            rollover::activate_from_settings((int)$data);
            return '';
        } catch (\Throwable $error) {
            return access::safe_message($error);
        }
    }
}
