import React from 'react';

import { createRoot } from 'react-dom/client';

import { App } from './app.jsx';

import {
    previewApi
} from './data/mockCatalogueCopyApi.js';


// Bootstrap is used only in standalone development.

import 'bootstrap/dist/css/bootstrap.min.css';

import '../styles.css';


const root = document.getElementById(
    'local-facultymanager-root'
);

root.dataset.preview = 'true';


createRoot(root).render(

    <App api={previewApi} />

);