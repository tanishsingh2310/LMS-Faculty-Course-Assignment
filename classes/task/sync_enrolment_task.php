<?php

namespace local_facultymanager\task;

defined('MOODLE_INTERNAL') || die();

use local_facultymanager\local\enrolment_sync;

final class sync_enrolment_task
    extends \core\task\adhoc_task {

    public function execute(): void {

        $data = $this->get_custom_data();

        $result = enrolment_sync::sync(

            (int)$data->catalogueid,

            (int)$data->userid

        );

        mtrace(

            'Instructor links added: '
            . $result['added']

            . '; conflicts: '
            . $result['conflicts']

        );

    }

}