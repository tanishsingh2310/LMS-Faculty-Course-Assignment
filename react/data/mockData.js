// Temporary data for local development only.
// This file will not be included in the production bundle.

import { roleSingular } from '../utils/roleLabels.js';


const staff = [

    // Visiting Faculty

    {
        id: 101,
        type: 'visiting',
        name: 'Rahul Sharma',
        designation: 'Visiting Professor',
        department: 'Computer Science',
        school: 'School of Engineering',
        email: 'rahul@example.invalid',
        coursecount: 3
    },

    {
        id: 102,
        type: 'visiting',
        name: 'Priya Patil',
        designation: 'Visiting Faculty',
        department: 'Mathematics',
        school: 'School of Science',
        email: 'priya@example.invalid',
        coursecount: 2
    },

    {
        id: 103,
        type: 'visiting',
        name: 'Rohit Shah',
        designation: 'Visiting Faculty',
        department: 'Management',
        school: 'School of Management',
        email: 'rohit@example.invalid',
        coursecount: 4
    },


    // Laboratory Instructors / Assistants / Technicians

    {
        id: 201,
        type: 'lab',
        name: 'Amit Deshmukh',
        designation: 'Laboratory Instructor',
        department: 'Computer Science',
        school: 'School of Engineering',
        email: 'amit@example.invalid',
        coursecount: 4
    },

    {
        id: 202,
        type: 'lab',
        name: 'Sneha Joshi',
        designation: 'Laboratory Instructor',
        department: 'Information Technology',
        school: 'School of Engineering',
        email: 'sneha@example.invalid',
        coursecount: 2
    },

    {
        id: 203,
        type: 'lab',
        name: 'Karan Mehta',
        designation: 'Laboratory Instructor',
        department: 'Electronics',
        school: 'School of Engineering',
        email: 'karan@example.invalid',
        coursecount: 5
    },


    // Teaching Staff

    {
        id: 301,
        type: 'teaching',
        name: 'Vikram Kulkarni',
        designation: 'Assistant Professor',
        department: 'Computer Science',
        school: 'School of Engineering',
        email: 'vikram@example.invalid',
        coursecount: 5
    },

    {
        id: 302,
        type: 'teaching',
        name: 'Neha Shah',
        designation: 'Associate Professor',
        department: 'Information Technology',
        school: 'School of Engineering',
        email: 'neha@example.invalid',
        coursecount: 3
    },

    {
        id: 303,
        type: 'teaching',
        name: 'Anjali Desai',
        designation: 'Professor',
        department: 'Mathematics',
        school: 'School of Science',
        email: 'anjali@example.invalid',
        coursecount: 6
    }

];


// Temporary preview API.

export async function mockApi(action, params = {}) {

    switch (action) {


        case 'dashboard':

            return {

                counts: {

                    visiting: staff.filter(
                        user => user.type === 'visiting'
                    ).length,

                    lab: staff.filter(
                        user => user.type === 'lab'
                    ).length,

                    teaching: staff.filter(
                        user => user.type === 'teaching'
                    ).length,

                    courses: 0

                }

            };


        case 'staff': {

            const search = String(
                params.search || ''
            ).trim().toLowerCase();


            const page = Math.max(
                0,
                Number(params.page) || 0
            );


            // Small page size for testing pagination.

            const pagesize = 2;


            const filtered = staff.filter(user => {

                if (user.type !== params.type) {

                    return false;

                }


                const searchable = [

                    user.name,

                    user.designation,

                    user.department,

                    user.school

                ].join(' ').toLowerCase();


                return searchable.includes(search);

            });


            return {

                rows: filtered.slice(

                    page * pagesize,

                    (page + 1) * pagesize

                ),

                total: filtered.length,

                pagesize

            };

        }


        case 'staffdetails': {

            const user = staff.find(user =>

                user.id === Number(params.userid)

                && user.type === params.type

            );


            if (!user) {

                throw new Error(

                    `Selected ${roleSingular(params.type)} not found.`

                );

            }


            return user;

        }


        default:

            throw new Error(
                `Unknown API action: ${action}`
            );

    }

}
