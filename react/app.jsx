import React from 'react';

import { AlertCircle } from 'lucide-react';

import Dashboard from './pages/Dashboard';

import StaffList from './pages/StaffList';

import AssignCourses from './pages/AssignCourses';

import CourseCatalogue from './pages/CourseCatalogue';

import CourseForm from './pages/CourseForm';

import AssignedInstructors from './pages/AssignedInstructors';

import BulkUpload from './pages/BulkUpload';
import ExistingCourseImport from './pages/ExistingCourseImport';
import AcademicRollover from './pages/AcademicRollover';

import Breadcrumb from './components/Breadcrumb';

import { navigate, useRoute } from './utils/navigation';


// ==================================================
// PAGE NOT FOUND
// ==================================================

function NotFound() {

    return (

        <>

            <Breadcrumb title="Page not found" />

            <div className="alert alert-warning">

                <div className="lfm-feedback-row">

                    <AlertCircle size={21} />

                    The requested page does not exist.

                </div>

            </div>


            <div>

                <button

                    type="button"

                    className="btn btn-primary"

                    onClick={() => navigate('/')}

                >

                    Back to Dashboard

                </button>

            </div>

        </>

    );
}


// ==================================================
// APPLICATION ROUTER
// ==================================================

export function App({ api }) {

    const route = useRoute();


    const [path, query = ''] = route.split('?');

    const params = new URLSearchParams(query);


    const catalogueFilters = {

        initialYearId: params.get('year') || '',

        initialSemesterId: params.get('semester') || '',

        initialArchived: params.get('archived') === '1'

    };


    const staffRoute = path.match(

        /^\/staff\/(visiting|lab|teaching)$/

    );


    const assignRoute = path.match(

        /^\/staff\/(visiting|lab|teaching)\/(\d+)\/assign$/

    );


    const editCourseRoute = path.match(

        /^\/courses\/(\d+)\/edit$/

    );


    const instructorsRoute = path.match(

        /^\/courses\/(\d+)\/instructors$/

    );


    let content;


    // Dashboard.

    if (path === '/') {

        content = <Dashboard api={api} />;

    }


    // Staff listing.

    else if (staffRoute) {

        content = (

            <StaffList

                key={route}

                api={api}

                type={staffRoute[1]}

            />

        );

    }


    // Course assignment.

    else if (assignRoute) {

        content = (

            <AssignCourses

                key={route}

                api={api}

                type={assignRoute[1]}

                userid={Number(assignRoute[2])}

            />

        );

    }


    // Course catalogue.

    else if (path === '/courses') {

        content = (

            <CourseCatalogue

                key={route}

                api={api}

                {...catalogueFilters}

            />

        );

    }


    // Create course catalogue entry.

    else if (path === '/courses/create') {

        content = (

            <CourseForm

                key={route}

                api={api}

                {...catalogueFilters}

            />

        );

    }


    // Bulk course upload.

    else if (path === '/courses/bulk-upload') {

        content = (

            <BulkUpload

                key={route}

                api={api}

                {...catalogueFilters}

            />

        );

    }


    else if (path === '/courses/rollover') {
        content = <AcademicRollover key={route} api={api} {...catalogueFilters} />;
    }

    else if (path === '/courses/import-existing') {
        content = <ExistingCourseImport key={route} api={api} {...catalogueFilters} />;
    }

    // Edit course catalogue entry.

    else if (editCourseRoute) {

        content = (

            <CourseForm

                key={route}

                api={api}

                id={Number(editCourseRoute[1])}

                {...catalogueFilters}

            />

        );

    }


    // Assigned instructors.

    else if (instructorsRoute) {

        content = (

            <AssignedInstructors

                key={route}

                api={api}

                id={Number(instructorsRoute[1])}

                {...catalogueFilters}

            />

        );

    }


    // Invalid route.

    else {

        content = <NotFound />;

    }


    return (

        <div className="lfm-app">

            {content}

        </div>

    );
}
