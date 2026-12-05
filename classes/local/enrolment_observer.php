<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

/** Remove only our owned role when its associated enrolment is suspended or deleted elsewhere. */
final class enrolment_observer {
    public static function changed(\core\event\base $event): void {
        global $DB, $CFG;
        require_once($CFG->libdir . '/enrollib.php');
        $id = (int) $event->objectid;
        $userid = (int) $event->relateduserid;
        $contextid = (int) $event->contextid;
        if (!$id || !$userid || !$contextid) {
            return;
        }
        $ue = $DB->get_record('user_enrolments', ['id' => $id, 'userid' => $userid]);
        if ($ue && (int) $ue->status === ENROL_USER_ACTIVE) {
            return;
        }
        // The plugin's own unassign operation already removes this role.
        // Do not modify external roles, enrolments or historical assignment rows.
        if (!\context::instance_by_id($contextid, IGNORE_MISSING)) {
            return;
        }
        role_unassign_all([
            'contextid' => $contextid,
            'userid' => $userid,
            'component' => config::COMPONENT,
            'itemid' => $id,
        ]);
    }
}
