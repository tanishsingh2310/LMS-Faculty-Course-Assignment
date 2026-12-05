<?php
namespace local_facultymanager\task;
defined('MOODLE_INTERNAL') || die();
final class rollover_task extends \core\task\scheduled_task {
    public function get_name(): string {
        return get_string('rollovertask', 'local_facultymanager');
    }
    public function execute(): void {
        \local_facultymanager\local\rollover::process();
    }
}
