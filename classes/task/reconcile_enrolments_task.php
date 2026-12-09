<?php

namespace local_facultymanager\task;

defined('MOODLE_INTERNAL') || die();

use local_facultymanager\local\enrolment_sync;

final class reconcile_enrolments_task
    extends \core\task\scheduled_task {

    public function get_name(): string {

        return get_string(

            'reconcileenrolmentstask',

            'local_facultymanager'

        );

    }


    public function execute(): void {

        global $DB;

        $ids = $DB->get_fieldset_sql(

            "SELECT DISTINCT a.catalogueid

               FROM {local_fm_assignment} a

               JOIN {course} c
                 ON c.id = a.courseid

           ORDER BY a.catalogueid"

        );


        $added = 0;
        $conflicts = 0;


        foreach ($ids as $id) {

            $result = enrolment_sync::sync(
                (int)$id
            );

            $added += $result['added'];

            $conflicts += $result['conflicts'];

        }


        mtrace(

            'Instructor links added: '
            . $added

            . '; conflicts: '
            . $conflicts

        );

    }

}