<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class lifecycle {
    public const HISTORY = 'local_fm_history';

    public static function record(int $id, string $action): void {
        global $DB, $USER;
        $DB->insert_record(self::HISTORY, (object) [
            'assignmentid' => $id, 'action' => $action,
            'actorid' => (int) $USER->id, 'timecreated' => time(),
        ]);
    }

    public static function history(int $id): array {
        global $DB;
        $rows = $DB->get_records_sql(
            "SELECT h.*, u.firstname, u.lastname, u.deleted, u.id AS actor
               FROM {local_fm_history} h LEFT JOIN {user} u ON u.id = h.actorid
              WHERE h.assignmentid = :id ORDER BY h.timecreated ASC, h.id ASC", ['id' => $id]);
        return array_values(array_map(static fn($row) => [
            'action' => $row->action,
            'actor' => $row->actor && !$row->deleted ? staff::name($row) : 'Unavailable administrator',
            'timecreated' => (int) $row->timecreated,
        ], $rows));
    }

    /** Read-only ownership check for the instructor table. Mutations check again under lock. */
    public static function can_unassign(\stdClass $row): bool {
        global $DB, $CFG;
        require_once($CFG->libdir . '/enrollib.php');
        if (($row->origin ?? 'generated') === 'imported' || !$row->active || !$row->enrolid || !$row->userenrolid || !$row->existingcourseid) {
            return false;
        }
        try {
            $actual = $DB->get_record('course', ['id' => $row->courseid], 'id,category');
            if (!$actual || !academic::scope((int)$row->categoryid)['assignmentwritable'] || !academic::scope((int)$actual->category)['assignmentwritable']) { return false; }
        } catch (\Throwable $error) { return false; }
        $context = \context_course::instance($row->courseid, IGNORE_MISSING);
        return $context && enrol_is_enabled('manual')
            && $DB->record_exists('enrol', ['id' => $row->enrolid, 'courseid' => $row->courseid,
                'enrol' => 'manual', 'status' => ENROL_INSTANCE_ENABLED])
            && $DB->record_exists('user_enrolments', ['id' => $row->userenrolid, 'enrolid' => $row->enrolid,
                'userid' => $row->userid, 'status' => ENROL_USER_ACTIVE])
            && $DB->record_exists('role_assignments', ['roleid' => $row->roleid, 'userid' => $row->userid,
                'contextid' => $context->id, 'component' => config::COMPONENT, 'itemid' => $row->userenrolid])
            && has_capability('enrol/manual:manage', $context)
            && has_capability('moodle/role:assign', $context)
            && array_key_exists($row->roleid, get_assignable_roles($context));
    }

    private static function tracked(\stdClass $row, int $expectedstatus): array {
        global $DB, $CFG;
        require_once($CFG->libdir . '/enrollib.php');
        if (($row->origin ?? 'generated') === 'imported' || !$row->enrolid || !$row->userenrolid) {
            access::fail('This older or imported assignment has no verified enrolment ownership. Administrator review is required.');
        }
        $actual = $DB->get_record('course', ['id' => $row->courseid], 'id,category');
        if (!$actual) {
            access::fail('The associated course no longer exists. Administrator review is required.');
        }
        rollover::require_assignment(academic::scope((int)$row->categoryid)['yearid']);
        rollover::require_assignment(academic::scope((int)$actual->category)['yearid']);
        $instance = $DB->get_record('enrol', ['id' => $row->enrolid, 'courseid' => $row->courseid, 'enrol' => 'manual']);
        $ue = $DB->get_record('user_enrolments', ['id' => $row->userenrolid, 'enrolid' => $row->enrolid, 'userid' => $row->userid]);
        $manual = enrol_get_plugin('manual');
        if (!$instance || !$ue || !$manual || !enrol_is_enabled('manual') || (int) $instance->status !== ENROL_INSTANCE_ENABLED || (int) $ue->status !== $expectedstatus) {
            access::fail('The tracked enrolment has changed or is unavailable. Administrator review is required.');
        }
        $context = \context_course::instance($row->courseid);
        require_capability('enrol/manual:manage', $context);
        require_capability('moodle/role:assign', $context);
        if (!array_key_exists($row->roleid, get_assignable_roles($context))) {
            access::fail('You cannot manage the recorded instructor role.');
        }
        if (!$manual->allow_manage($instance)) {
            access::fail('The tracked enrolment cannot be managed.');
        }
        $role = ['roleid' => $row->roleid, 'userid' => $row->userid, 'contextid' => $context->id,
            'component' => config::COMPONENT, 'itemid' => $row->userenrolid];
        $hasrole = $DB->record_exists('role_assignments', $role);
        if ($hasrole !== ($expectedstatus === ENROL_USER_ACTIVE)) {
            access::fail('The tracked instructor role has changed. Administrator review is required.');
        }
        return [$manual, $instance, $context, $ue];
    }

    public static function unassign(int $id): array {
        global $DB, $CFG;
        require_once($CFG->libdir . '/enrollib.php');
        $lock = access::lock();
        try {
            $row = $DB->get_record(catalogue::ASSIGNMENTS, ['id' => $id]);
            if (!$row || !$row->active) {
                access::fail('This assignment is not active.');
            }
            $virtual = catalogue::require_course((int)$row->catalogueid);
            rollover::require_assignment(academic::scope((int)$virtual->categoryid)['yearid']);
            rollover::require_assignment(academic::scope((int)$row->categoryid)['yearid']);
            [$manual, $instance, $context] = self::tracked($row, ENROL_USER_ACTIVE);
            $transaction = $DB->start_delegated_transaction();
            try {
                // Preserve the enrolment record and all course content.
                $manual->update_user_enrol($instance, $row->userid, ENROL_USER_SUSPENDED);
                role_unassign($row->roleid, $row->userid, $context->id, config::COMPONENT, $row->userenrolid);
                if (!$DB->record_exists('user_enrolments', ['id' => $row->userenrolid, 'status' => ENROL_USER_SUSPENDED]) ||
                    $DB->record_exists('role_assignments', ['roleid' => $row->roleid, 'userid' => $row->userid,
                        'contextid' => $context->id, 'component' => config::COMPONENT, 'itemid' => $row->userenrolid])) {
                    access::fail('Unable to verify enrolment suspension and role removal.');
                }
                $DB->set_field(catalogue::ASSIGNMENTS, 'active', 0, ['id' => $id]);
                self::record($id, 'unassigned');
                $transaction->allow_commit();
            } catch (\Throwable $error) {
                $transaction->rollback($error);
            }
            return ['assignmentid' => $id, 'active' => false,
                'otheractiveenrolment' => is_enrolled($context, $row->userid, '', true)];
        } finally {
            $lock->release();
        }
    }

    // Called inside assignment::run's shared lock and transaction.
    public static function reactivate(\stdClass $row, \stdClass $virtual, int $roleid, string $type): array {
        global $DB;
        if ($row->active || (int) $row->roleid !== $roleid || $row->stafftype !== $type) {
            access::fail('The previous assignment role or staff type differs. Administrator review is required.');
        }
        $course = $DB->get_record('course', ['id' => $row->courseid]);
        if (!$course || (int) $course->category !== (int) $virtual->categoryid) {
            access::fail('The previous course is missing or its category differs. Administrator review is required.');
        }
        [$manual, $instance, $context, $ue] = self::tracked($row, ENROL_USER_SUSPENDED);
        require_capability('enrol/manual:enrol', $context);
        if ((int) $ue->timestart > time() || ((int) $ue->timeend !== 0 && (int) $ue->timeend <= time())) {
            access::fail('The previous enrolment dates need administrator review.');
        }
        $manual->update_user_enrol($instance, $row->userid, ENROL_USER_ACTIVE);
        role_assign($row->roleid, $row->userid, $context->id, config::COMPONENT, $row->userenrolid);
        if (!$DB->record_exists('user_enrolments', ['id' => $row->userenrolid, 'status' => ENROL_USER_ACTIVE]) ||
            !$DB->record_exists('role_assignments', ['roleid' => $row->roleid, 'userid' => $row->userid,
                'contextid' => $context->id, 'component' => config::COMPONENT, 'itemid' => $row->userenrolid]) ||
            !is_enrolled($context, $row->userid, '', true)) {
            access::fail('Reactivation could not be verified.');
        }
        $DB->set_field(catalogue::ASSIGNMENTS, 'active', 1, ['id' => $row->id]);
        self::record((int) $row->id, 'reassigned');
        return ['catalogueid' => (int) $row->catalogueid, 'courseid' => (int) $row->courseid,
            'fullname' => $row->fullname, 'shortname' => $row->shortname];
    }
}
