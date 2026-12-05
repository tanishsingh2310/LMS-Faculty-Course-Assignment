# Faculty & Course Assignment

A comprehensive faculty and course management plugin for a Learning Management System (LMS), designed to streamline academic administration, instructor allocation and course lifecycle management within educational institutions.

## Overview

The Faculty & Course Assignment plugin provides a centralized interface for managing faculty members, laboratory personnel, virtual course catalogues and instructor-course relationships.

It enables institutions to organize academic courses across semesters and academic years while reducing repetitive administrative work through automated course creation, migration and academic-year rollover.

## Key Features

- Visiting Faculty management
- Laboratory Instructors / Assistants / Technicians management
- Teaching Staff management
- Centralized virtual course catalogue
- Instructor-based course generation and assignment
- Instructor unassignment and reassignment
- Assignment history and lifecycle management
- Advanced searching, sorting, filtering and pagination
- Bulk course creation using CSV and ZIP files
- Existing LMS course migration
- Duplicate course and assignment prevention
- Automatic academic-year rollover
- Previous academic-year locking
- Recursive academic category matching
- Responsive interface with native LMS theme integration
- Role-based access control
- Centralized confirmation dialogs
- Downloadable administrative reports

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, JavaScript |
| Backend | PHP |
| Database | MariaDB / MySQL |
| Database Schema | XMLDB |
| Styling | CSS, Bootstrap-compatible components |
| Icons | Lucide React |
| Build Tool | esbuild |

## Project Structure

facultymanager/
├── classes/
│   ├── admin/
│   ├── custompages/
│   ├── local/
│   ├── privacy/
│   └── task/
├── db/
├── lang/
├── react/
│   ├── api/
│   ├── components/
│   ├── data/
│   ├── pages/
│   └── utils/
├── ajax.php
├── image.php
├── settings.php
├── styles.css
├── version.php
└── package-install.mjs


## Local Development

Install the frontend dependencies:

cd react
npm ci


Start the development server:

npm run dev


Open `http://127.0.0.1:5173`.

## Production Build

npm run build


## Installation Package

From the main plugin directory, execute:

node package-install.mjs

This generates the installation archive with compiled frontend assets and required backend files.

## Academic Management

The plugin supports hierarchical academic categories, semester-based course catalogues, fixed institutional role mappings and automatic course rollover between consecutive academic years.

Historical academic-year records are protected against unintended modification through backend-enforced restrictions.

## Integration Requirements

- Compatible LMS installation
- PHP and MariaDB / MySQL environment
- Custom Pages parent plugin
- Existing institutional faculty and laboratory roles
- Configured academic category hierarchy
- Scheduled-task service for automatic rollover

## Project Status

Active development and institutional deployment testing.

## License

Subject to applicable platform licensing requirements and institutional approval.