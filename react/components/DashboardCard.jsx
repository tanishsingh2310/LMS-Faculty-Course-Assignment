import React from 'react';

import {
    ArrowUpRight,
    ChevronRight
} from 'lucide-react';


export default function DashboardCard({

    title,
    description,
    count,
    icon: Icon,
    path

}) {

    return (

        <a

            href={`#${path}`}

            className="
                card
                lfm-dashboard-card
                text-decoration-none
                text-reset
                h-100
            "

        >

            <div className="card-body lfm-card-body">

                <div className="lfm-card-header">

                    <div className="lfm-card-icon text-primary">

                        <Icon

                            size={32}

                            strokeWidth={1.8}

                        />

                    </div>

                    <ArrowUpRight

                        size={20}

                        className="text-muted"

                    />

                </div>


                <div className="lfm-card-content">

                    <div className="lfm-card-count">

                        {count ?? '—'}

                    </div>

                    <h2 className="h5">

                        {title}

                    </h2>

                    <p className="text-muted small">

                        {description}

                    </p>

                </div>

            </div>


            <div className="
                card-footer
                bg-transparent
                lfm-card-footer
                text-primary
            ">

                <span>View details</span>

                <ChevronRight size={18} />

            </div>

        </a>

    );

}