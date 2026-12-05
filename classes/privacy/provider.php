<?php

namespace local_facultymanager\privacy;

defined('MOODLE_INTERNAL') || die();

use core_privacy\local\metadata\collection;

use core_privacy\local\request\contextlist;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\userlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\writer;

use local_facultymanager\local\access;
use local_facultymanager\local\catalogue;
use local_facultymanager\local\lifecycle;

final class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\plugin\provider,
    \core_privacy\local\request\core_userlist_provider {

    public static function get_metadata(
        collection $collection
    ): collection {

        $tables = [

            catalogue::TABLE => [
                'createdby', 'everassigned',
                'categoryid',
                'fullname',
                'overview',
                'timecreated',
                'timemodified',
            ],

            catalogue::ASSIGNMENTS => [
                'catalogueid',
                'userid',
                'courseid',
                'categoryid',
                'roleid',
                'stafftype',
                'fullname',
                'shortname',
                'instructorname',
                'overview',
                'assignedby',
                'active', 'enrolid', 'userenrolid', 'origin',
                'timecreated',
            ],
            lifecycle::HISTORY => ['assignmentid', 'actorid', 'action', 'timecreated'],
            'local_fm_rollover' => ['sourceyear','targetyear','sourcename','targetname','startyear','closedyears','status','timecreated','timemodified'],
            'local_fm_rollitem' => ['runid','sourceid','fullname','sourcepath','targetpath','targetid','status','message','timemodified'],
        ];

        foreach ($tables as $table => $fields) {

            $metadata = [];

            foreach ($fields as $field) {

                $metadata[$field] =
                    'privacy:metadata:' . $field;
            }

            $collection->add_database_table(
                $table,
                $metadata,
                'privacy:metadata:' . $table
            );
        }

        $collection->add_subsystem_link(
            'core_files',
            [],
            'privacy:metadata:core_files'
        );

        $collection->add_subsystem_link(
            'core_course',
            [],
            'privacy:metadata:core_course'
        );

        $collection->add_subsystem_link(
            'core_enrol',
            [],
            'privacy:metadata:core_enrol'
        );

        return $collection;
    }

    public static function get_contexts_for_userid(
        int $userid
    ): contextlist {

        global $DB;

        $list = new contextlist();

        if (
            $DB->record_exists(
                catalogue::TABLE,
                ['createdby' => $userid]
            )
            || $DB->record_exists(
                catalogue::ASSIGNMENTS,
                ['userid' => $userid]
            )
            || $DB->record_exists(
                catalogue::ASSIGNMENTS,
                ['assignedby' => $userid]
            )
            || $DB->record_exists(lifecycle::HISTORY, ['actorid' => $userid])
        ) {
            $list->add_system_context();
        }

        return $list;
    }

    public static function get_users_in_context(
        userlist $userlist
    ): void {

        if (
            $userlist->get_context()->contextlevel
            !== CONTEXT_SYSTEM
        ) {
            return;
        }

        $fields = [
            [catalogue::TABLE, 'createdby'],
            [catalogue::ASSIGNMENTS, 'userid'],
            [catalogue::ASSIGNMENTS, 'assignedby'],
            [lifecycle::HISTORY, 'actorid'],
        ];

        foreach ($fields as [$table, $field]) {

            $userlist->add_from_sql(
                $field,
                "SELECT $field
                   FROM {" . $table . "}
                  WHERE $field > 0",
                []
            );
        }
    }

    public static function export_user_data(
        approved_contextlist $contextlist
    ): void {

        global $DB;

        $userid = (int) $contextlist->get_user()->id;

        foreach ($contextlist->get_contexts() as $context) {

            if ($context->contextlevel !== CONTEXT_SYSTEM) {
                continue;
            }

            $data = [

                'created_catalogue' => array_values(
                    $DB->get_records(
                        catalogue::TABLE,
                        ['createdby' => $userid],
                        'id ASC',
                        'id,categoryid,fullname,overview,timecreated,timemodified'
                    )
                ),

                'received_assignments' => array_values(
                    $DB->get_records(
                        catalogue::ASSIGNMENTS,
                        ['userid' => $userid],
                        'id ASC',
                        'id,catalogueid,courseid,categoryid,roleid,stafftype,'
                        . 'fullname,shortname,instructorname,overview,timecreated,active,enrolid,userenrolid,origin'
                    )
                ),

                'performed_assignments' => array_values(
                    $DB->get_records(
                        catalogue::ASSIGNMENTS,
                        ['assignedby' => $userid],
                        'id ASC',
                        'id,catalogueid,roleid,timecreated'
                    )
                ),
            ];

            $data['assignment_history'] = array_values($DB->get_records_sql(
                "SELECT h.id, h.assignmentid, h.action, h.timecreated
                   FROM {local_fm_history} h JOIN {local_fm_assignment} a ON a.id = h.assignmentid
                  WHERE a.userid = :userid OR h.actorid = :actorid
                  ORDER BY h.timecreated ASC, h.id ASC", ['userid' => $userid, 'actorid' => $userid]));
            writer::with_context($context)->export_data(
                [
                    get_string(
                        'pluginname',
                        'local_facultymanager'
                    ),
                ],
                (object) $data
            );
        }
    }

    private static function delete_user(int $userid): void {

        global $DB;

        $DB->set_field(
            catalogue::TABLE,
            'createdby',
            0,
            ['createdby' => $userid]
        );

        $DB->set_field(
            catalogue::ASSIGNMENTS,
            'assignedby',
            0,
            ['assignedby' => $userid]
        );

        $DB->set_field(lifecycle::HISTORY, 'actorid', 0, ['actorid' => $userid]);
        $DB->delete_records_select(lifecycle::HISTORY,
            'assignmentid IN (SELECT id FROM {local_fm_assignment} WHERE userid = :userid)', ['userid' => $userid]);
        $DB->delete_records(
            catalogue::ASSIGNMENTS,
            ['userid' => $userid]
        );
    }

    public static function delete_data_for_user(
        approved_contextlist $contextlist
    ): void {

        foreach ($contextlist->get_contexts() as $context) {

            if ($context->contextlevel !== CONTEXT_SYSTEM) {
                continue;
            }

            $lock = access::lock();

            try {

                self::delete_user(
                    (int) $contextlist->get_user()->id
                );

            } finally {
                $lock->release();
            }
        }
    }

    public static function delete_data_for_users(
        approved_userlist $userlist
    ): void {

        if (
            $userlist->get_context()->contextlevel
            !== CONTEXT_SYSTEM
        ) {
            return;
        }

        $lock = access::lock();

        try {

            foreach ($userlist->get_userids() as $userid) {
                self::delete_user((int) $userid);
            }

        } finally {
            $lock->release();
        }
    }

    public static function delete_data_for_all_users_in_context(
        \context $context
    ): void {

        global $DB;

        if ($context->contextlevel !== CONTEXT_SYSTEM) {
            return;
        }

        $lock = access::lock();

        try {

            $DB->set_field(catalogue::TABLE, 'createdby', 0);

            $DB->delete_records(lifecycle::HISTORY);
            $DB->delete_records(catalogue::ASSIGNMENTS);

        } finally {
            $lock->release();
        }
    }
}