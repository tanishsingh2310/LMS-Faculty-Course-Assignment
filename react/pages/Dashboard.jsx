import React, { useState, useEffect } from 'react';

import {
    UsersRound,
    FlaskConical,
    GraduationCap,
    BookOpen
} from 'lucide-react';

import DashboardCard from '../components/DashboardCard';
import { ROLE_LABELS } from '../utils/roleLabels';


const cards = [
    {
        id: 'visiting',
        title: ROLE_LABELS.visiting,
        description:
            'Manage visiting faculty and course assignments.',
        icon: UsersRound,
        path: '/staff/visiting'
    },
    {
        id: 'lab',
        title: ROLE_LABELS.lab,
        description:
            'Manage laboratory instructors, assistants and technicians and their course assignments.',
        icon: FlaskConical,
        path: '/staff/lab'
    },
    {
        id: 'teaching',
        title: ROLE_LABELS.teaching,
        description:
            'Manage teaching staff and course allocations.',
        icon: GraduationCap,
        path: '/staff/teaching'
    },
    {
        id: 'courses',
        title: 'Courses',
        description:
            'Create and manage the virtual course catalogue.',
        icon: BookOpen,
        path: '/courses'
    }
];


export default function Dashboard({ api }) {

    const [counts, setCounts] = useState({});
    const [currentYear, setCurrentYear] = useState(null);
    const [error, setError] = useState('');


    useEffect(() => {

        let active = true;

        api('academic')

            .then(data => {

                if (active) {

                    setCurrentYear(
                        data.years.find(
                            year => year.id === data.currentyearid
                        )?.name || 'Not configured'
                    );

                }

            })

            .catch(() => {

                if (active) {
                    setCurrentYear('Unavailable');
                }

            });


        api('dashboard')

            .then(data => {

                if (active) {
                    setCounts(data.counts);
                }

            })

            .catch(err => {

                if (active) {
                    setError(err.message);
                }

            });


        return () => {
            active = false;
        };

    }, [api]);


    return (

        <div className="lfm-dashboard">

            {currentYear && (

                <section className="lfm-academic-panel">

                    <strong>
                        Current Academic Year
                    </strong>

                    <p className="mb-0">
                        {currentYear}
                    </p>

                </section>

            )}


            {error && (

                <div
                    className="alert alert-danger"
                    role="alert"
                >
                    {error}
                </div>

            )}


            <section

                className="lfm-dashboard-grid"

                aria-label="Management sections"

            >

                {cards.map(card => (

                    <DashboardCard

                        key={card.id}

                        title={card.title}

                        description={card.description}

                        icon={card.icon}

                        path={card.path}

                        count={counts[card.id]}

                    />

                ))}

            </section>

        </div>

    );

}