import React from 'react';

import {

    Home,
    ChevronRight,
    ArrowLeft

} from 'lucide-react';


import { navigate } from '../utils/navigation';


export default function Breadcrumb({

    title,

    backPath = '/'

}) {

    return (

        <nav

            className="lfm-navigation-bar"

            aria-label="Faculty & Course Assignment navigation"

        >

            <div className="lfm-breadcrumb">

                <a

                    href="#/"

                    className="lfm-breadcrumb-link"

                >

                    <Home size={16} />

                    Faculty & Course Assignment

                </a>


                <ChevronRight

                    size={15}

                    className="text-muted"

                />


                <span aria-current="page">

                    {title}

                </span>

            </div>


            <button

                type="button"

                className="
                    btn
                    btn-outline-secondary
                    btn-sm
                    lfm-inline-button
                "

                onClick={() => navigate(backPath)}

            >

                <ArrowLeft size={16} />

                Back

            </button>

        </nav>

    );

}