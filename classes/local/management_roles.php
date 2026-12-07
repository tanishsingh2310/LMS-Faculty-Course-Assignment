<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class management_roles {

    public const ROLES = [
        'authority',
        'deans',
        'hods',
        'pcs'
    ];


    // Grant only the plugin's management capability.
    //
    // Do not grant unrestricted core course permissions.
    // Existing explicit permissions are retained.

    public static function grant(): array {

        global $DB;

        $cap = 'local/facultymanager:manage';

        if (!get_capability_info($cap, false)) {

            return [
                'status' =>
                    'Capability not registered; complete upgrade first.'
            ];
        }

        $context = \context_system::instance();

        $ids = [];

        $report = [];


        foreach (self::ROLES as $shortname) {

            $role = $DB->get_record(
                'role',
                ['shortname' => $shortname]
            );

            if (
                !$role
                || $role->shortname !== $shortname
                || !in_array(
                    CONTEXT_SYSTEM,
                    array_map(
                        'intval',
                        get_role_contextlevels($role->id)
                    ),
                    true
                )
            ) {
                $report[$shortname] =
                    'Missing role or System context not enabled';

                continue;
            }


            assign_capability(
                $cap,
                CAP_ALLOW,
                (int)$role->id,
                $context->id,
                false
            );


            $permission = $DB->get_field(
                'role_capabilities',
                'permission',
                [
                    'contextid' => $context->id,
                    'roleid' => $role->id,
                    'capability' => $cap
                ]
            );

            $report[$shortname] =
                (int)$permission === CAP_ALLOW
                    ? 'Allowed'
                    : 'Existing explicit permission retained';

            if ((int)$permission === CAP_ALLOW) {

                $ids[] = (int)$role->id;
            }
        }


        // Custom Pages has an independent role allowlist.
        // Add the four management roles without removing
        // other existing selections.

        foreach (
            $DB->get_records(
                'local_custompages_pages',
                [
                    'provider' => config::COMPONENT,
                    'providerslug' => 'faculty-management'
                ]
            ) as $page
        ) {

            foreach ($ids as $id) {

                $key = [
                    'pageid' => $page->id,
                    'roleid' => $id
                ];

                if (
                    !$DB->record_exists(
                        'local_custompages_roles',
                        $key
                    )
                ) {
                    $DB->insert_record(
                        'local_custompages_roles',
                        (object)$key
                    );
                }
            }
        }

        return $report;
    }
}
