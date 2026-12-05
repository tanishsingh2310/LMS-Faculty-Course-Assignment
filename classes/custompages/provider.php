<?php

namespace local_facultymanager\custompages;

defined('MOODLE_INTERNAL') || die();

use local_facultymanager\local\access;
use local_facultymanager\local\config;

final class provider implements \local_custompages\provider {

    public const SLUG = 'faculty-management';

    public function get_pages(): array {

        return [
            [
                'slug' => self::SLUG,
                'title' => get_string(
                    'pluginname',
                    config::COMPONENT
                ),
            ],
        ];
    }

    public function can_view_page(string $slug): bool {

        return $slug === self::SLUG
            && access::allowed();
    }

    private static function valid_asset(
        string $builddir,
        string $path,
        string $extension
    ): bool {

        $pattern = '~^assets/app-[A-Za-z0-9_-]+\.'
            . preg_quote($extension, '~')
            . '$~D';

        return preg_match($pattern, $path) === 1
            && is_readable($builddir . '/' . $path);
    }

    public function render_page(string $slug): void {

        global $OUTPUT;

        if ($slug !== self::SLUG) {

            throw new \moodle_exception(
                'pageunavailable',
                config::COMPONENT
            );
        }

        $publicslug = required_param(
            'slug',
            PARAM_ALPHANUMEXT
        );

        access::require_page($publicslug);

        $plugindir = dirname(__DIR__, 2);

        $builddir = $plugindir . '/build/ui';

        $manifestpath = $builddir . '/manifest.json';

        $manifest = is_readable($manifestpath)
            ? json_decode(file_get_contents($manifestpath), true)
            : null;

        $entry = $manifest['production.jsx'] ?? null;

        $valid = is_array($entry)
            && is_string($entry['file'] ?? null)
            && self::valid_asset(
                $builddir,
                $entry['file'],
                'js'
            )
            && is_array($entry['css'] ?? null);

        if ($valid) {

            foreach ($entry['css'] as $css) {

                if (
                    !is_string($css)
                    || !self::valid_asset($builddir, $css, 'css')
                ) {

                    $valid = false;

                    break;
                }
            }
        }

        if (!$valid) {

            echo $OUTPUT->notification(
                get_string('buildmissing', config::COMPONENT),
                \core\output\notification::NOTIFY_ERROR
            );

            return;
        }

        $assetbase = '/local/facultymanager/build/ui/';

        foreach ($entry['css'] as $css) {

            $url = new \moodle_url($assetbase . $css);

            echo \html_writer::empty_tag(
                'link',
                [
                    'rel' => 'stylesheet',
                    'href' => $url->out(false),
                ]
            );
        }

        // React root element with LearningPlex configuration.

        echo \html_writer::div(
            '',
            'lfm',
            [
                'id' => 'local-facultymanager-root',

                'data-endpoint' => (new \moodle_url(
                    '/local/facultymanager/ajax.php'
                ))->out(false),

                'data-sesskey' => sesskey(),

                'data-pageslug' => $publicslug,

                'data-moodle' => 'true',
            ]
        );

        $script = new \moodle_url(
            $assetbase . $entry['file']
        );

        echo \html_writer::tag(
            'script',
            '',
            [
                'type' => 'module',
                'src' => $script->out(false),
            ]
        );
    }
}