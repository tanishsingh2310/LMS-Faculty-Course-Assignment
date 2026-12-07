<?php

defined('MOODLE_INTERNAL') || die();

function xmldb_local_facultymanager_upgrade($oldversion): bool {
    global $DB;
    $dbman = $DB->get_manager();
    if ($oldversion < 2026120401) {
        $catalogue = new xmldb_table('local_fm_catalogue');
        $field = new xmldb_field('everassigned', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'active');
        if (!$dbman->field_exists($catalogue, $field)) {
            $dbman->add_field($catalogue, $field);
        }
        $assignment = new xmldb_table('local_fm_assignment');
        foreach ([
            ['active', '1', '1', 'overview'],
            ['enrolid', '10', '0', 'active'],
            ['userenrolid', '10', '0', 'enrolid'],
        ] as [$name, $length, $default, $previous]) {
            $field = new xmldb_field($name, XMLDB_TYPE_INTEGER, $length, null, XMLDB_NOTNULL, null, $default, $previous);
            if (!$dbman->field_exists($assignment, $field)) {
                $dbman->add_field($assignment, $field);
            }
        }
        $history = new xmldb_table('local_fm_history');
        $history->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $history->add_field('assignmentid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $history->add_field('action', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL);
        $history->add_field('actorid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $history->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $history->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $history->add_key('assignment', XMLDB_KEY_FOREIGN, ['assignmentid'], 'local_fm_assignment', ['id']);
        $history->add_index('actorid', XMLDB_INDEX_NOTUNIQUE, ['actorid']);
        if (!$dbman->table_exists($history)) {
            $dbman->create_table($history);
        }
        // Never infer ownership of an old enrolment. Only backfill known history.
        $records = $DB->get_recordset('local_fm_assignment', null, 'id ASC', 'id,catalogueid,assignedby,timecreated');
        try {
            foreach ($records as $record) {
                $DB->set_field('local_fm_catalogue', 'everassigned', 1, ['id' => $record->catalogueid]);
                if (!$DB->record_exists('local_fm_history', ['assignmentid' => $record->id, 'action' => 'assigned'])) {
                    $DB->insert_record('local_fm_history', (object) [
                        'assignmentid' => $record->id, 'action' => 'assigned',
                        'actorid' => $record->assignedby, 'timecreated' => $record->timecreated,
                    ]);
                }
            }
        } finally {
            $records->close();
        }
        upgrade_plugin_savepoint(true, 2026120401, 'local', 'facultymanager');
    }
    if ($oldversion < 2026120402) {
        $table = new xmldb_table('local_fm_assignment');
        $origin = new xmldb_field('origin', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, 'generated', 'active');
        if (!$dbman->field_exists($table, $origin)) {
            $dbman->add_field($table, $origin);
        }
        $oldindex = new xmldb_index('actual_course', XMLDB_INDEX_UNIQUE, ['courseid']);
        $newindex = new xmldb_index('actual_course_user', XMLDB_INDEX_UNIQUE, ['courseid', 'userid']);
        // Add the new uniqueness constraint before removing the older, stricter one.
        if (!$dbman->index_exists($table, $newindex)) {
            $dbman->add_index($table, $newindex);
        }
        if ($dbman->index_exists($table, $oldindex)) {
            $dbman->drop_index($table, $oldindex);
        }
        upgrade_plugin_savepoint(true, 2026120402, 'local', 'facultymanager');
    }
    if ($oldversion < 2026120403) {
        $table = new xmldb_table('local_fm_rollover');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('sourceyear', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('targetyear', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_field('sourcename', XMLDB_TYPE_CHAR, '255', null, XMLDB_NOTNULL, null, null);
        $table->add_field('targetname', XMLDB_TYPE_CHAR, '255', null, XMLDB_NOTNULL, null, null);
        $table->add_field('startyear', XMLDB_TYPE_INTEGER, '4', null, XMLDB_NOTNULL, null, null);
        $table->add_field('closedyears', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL);
        $table->add_field('status', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, null);
        $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_index('targetyear', XMLDB_INDEX_UNIQUE, ['targetyear']);
        $table->add_index('startyear', XMLDB_INDEX_UNIQUE, ['startyear']);
        if (!$dbman->table_exists($table)) { $dbman->create_table($table); }
        $table = new xmldb_table('local_fm_rollitem');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('runid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_field('sourceid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_field('fullname', XMLDB_TYPE_CHAR, '254', null, XMLDB_NOTNULL, null, null);
        $table->add_field('sourcepath', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL, null, null);
        $table->add_field('targetpath', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL, null, null);
        $table->add_field('targetid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('status', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, null);
        $table->add_field('message', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL, null, null);
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('rollover', XMLDB_KEY_FOREIGN, ['runid'], 'local_fm_rollover', ['id']);
        $table->add_index('run_source', XMLDB_INDEX_UNIQUE, ['runid', 'sourceid']);
        $table->add_index('run_status', XMLDB_INDEX_NOTUNIQUE, ['runid', 'status']);
        if (!$dbman->table_exists($table)) { $dbman->create_table($table); }
        upgrade_plugin_savepoint(true, 2026120403, 'local', 'facultymanager');
    }
    // Phase 6: upload policy hardening and release packaging; no schema changes.
    if ($oldversion < 2026120404) {
        upgrade_plugin_savepoint(true, 2026120404, 'local', 'facultymanager');
    }
    // Current-year selection is now a native settings control; no schema changes.
    if ($oldversion < 2026120405) {
        upgrade_plugin_savepoint(true, 2026120405, 'local', 'facultymanager');
    }
    // Capability readiness guard; normal component upgrade registers capabilities.
    // No database schema changes are required.
    if ($oldversion < 2026120406) {
        upgrade_plugin_savepoint(true, 2026120406, 'local', 'facultymanager');
    }
    // Fixed role shortnames and native year selector; existing data remains untouched.
    if ($oldversion < 2026120407) {
        upgrade_plugin_savepoint(true, 2026120407, 'local', 'facultymanager');
    }
    // Accept shortened academic-year names; no schema or data changes.
    if ($oldversion < 2026120408) {
        upgrade_plugin_savepoint(true, 2026120408, 'local', 'facultymanager');
    }
    if ($oldversion < 2026120700) {

        // Remove relationships to actual courses
        // deleted before this observer was introduced.

        \local_facultymanager\local\lifecycle::prune_missing();


        // Enable existing institutional management roles.

        \local_facultymanager\local\management_roles::grant();


        upgrade_plugin_savepoint(
            true,
            2026120700,
            'local',
            'facultymanager'
        );
    }

    return true;
}
