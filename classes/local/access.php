<?php

namespace local_facultymanager\local;

defined('MOODLE_INTERNAL') || die();

final class access {

    private const CAPABILITY = 'local/facultymanager:manage';

    /** Navigation providers can be discovered before plugin capabilities are registered. */
    private static function capability_ready(): bool {
        return !during_initial_install()
            && get_capability_info(self::CAPABILITY, false) !== null;
    }

    public static function allowed(): bool {
        return isloggedin()
            && !isguestuser()
            && self::capability_ready()
            && has_capability(self::CAPABILITY, \context_system::instance());
    }

    public static function require_page(string $publicslug): void {
        require_login(null, false);

        // Fail closed without asking accesslib to check an unregistered capability.
        if (isguestuser() || !self::capability_ready()) {
            throw new \moodle_exception('pageunavailable', config::COMPONENT);
        }

        require_capability(self::CAPABILITY, \context_system::instance());

        $page = \local_custompages\manager::
            get_page_by_slug($publicslug);

        $provider =
            new \local_facultymanager\custompages\provider();

        if (
            !$page
            || !(int) $page->visible
            || $page->provider !== config::COMPONENT
            || $page->providerslug !== $provider::SLUG
            || !\local_custompages\manager::
                can_user_view_page($page, $provider)
        ) {

            throw new \moodle_exception(
                'pageunavailable',
                config::COMPONENT
            );
        }
    }

    public static function fail(string $message): never {

        throw new \moodle_exception(
            'invalidrequest',
            config::COMPONENT,
            '',
            $message
        );
    }

    public static function lock() {

        $factory = \core\lock\lock_config::
            get_lock_factory(config::COMPONENT);

        $lock = $factory->get_lock(
            'catalogue-write',
            30
        );

        if (!$lock) {
            self::fail(
                'Another management operation is running. Try again.'
            );
        }

        return $lock;
    }

    public static function safe_message(\Throwable $error): string {

        if (
            $error instanceof \moodle_exception
            && $error->module === config::COMPONENT
            && $error->errorcode === 'invalidrequest'
        ) {
            return $error->getMessage();
        }

        if ($error instanceof \required_capability_exception) {
            return 'You do not have the required LearningPlex permission.';
        }

        error_log(
            config::COMPONENT
            . ': '
            . get_class($error)
        );

        return get_string('requestfailed', config::COMPONENT);
    }
}