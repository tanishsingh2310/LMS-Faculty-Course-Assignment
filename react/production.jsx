import React from 'react';

import { createRoot } from 'react-dom/client';

import { App } from './app.jsx';

import { createFacultyApi } from './api/facultyApi.js';

import './moodle-theme.css';


// ==================================================
// MOODLE THEME DETECTION
// ==================================================

function applyMoodleTheme(root) {

    const probe = document.createElement('div');

    Object.assign(probe.style, {

        position: 'absolute',

        visibility: 'hidden',

        pointerEvents: 'none',

        left: '-10000px'
    });

    const button = document.createElement('button');

    button.type = 'button';

    button.className = 'btn btn-primary';

    button.textContent = 'Theme';

    const card = document.createElement('div');

    card.className = 'card';

    const muted = document.createElement('span');

    muted.className = 'text-muted';

    muted.textContent = 'Theme';

    probe.append(button, card, muted);

    root.appendChild(probe);

    try {

        const buttonStyle = getComputedStyle(button);

        const cardStyle = getComputedStyle(card);

        const mutedStyle = getComputedStyle(muted);

        const bodyStyle = getComputedStyle(document.body);

        function setColour(name, value) {

            if (
                value
                && value !== 'transparent'
                && value !== 'rgba(0, 0, 0, 0)'
            ) {
                root.style.setProperty(name, value);
            }
        }

        setColour(
            '--lfm-native-primary',
            buttonStyle.backgroundColor
        );

        setColour(
            '--lfm-native-surface',
            cardStyle.backgroundColor
        );

        setColour(
            '--lfm-native-border',
            cardStyle.borderTopColor
        );

        setColour(
            '--lfm-native-muted',
            mutedStyle.color
        );

        setColour(
            '--lfm-native-text',
            bodyStyle.color
        );

        setColour(
            '--lfm-native-page',
            bodyStyle.backgroundColor
        );

    } finally {

        probe.remove();
    }
}


// ==================================================
// APPLICATION INITIALISATION
// ==================================================

const root = document.getElementById(
    'local-facultymanager-root'
);

if (root) {

    try {

        // Do not apply the local preview palette.

        delete root.dataset.preview;

        root.dataset.moodle = 'true';

        applyMoodleTheme(root);

        const api = createFacultyApi(root);

        createRoot(root).render(
            <App api={api} />
        );

    } catch (error) {

        console.error(
            'Faculty & Course Assignment initialization failed.',
            error
        );

        const notice = document.createElement('div');

        notice.className = 'alert alert-danger';

        notice.setAttribute('role', 'alert');

        notice.textContent =
            error.message
            || 'Unable to initialize Faculty & Course Assignment.';

        root.replaceChildren(notice);
    }
}