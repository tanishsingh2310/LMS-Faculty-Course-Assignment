import React from 'react';

import { roleSingular } from '../utils/roleLabels';


function ProfileDetail({ label, value }) {

    return (

        <div className="lfm-profile-detail">

            <span>
                {label}
            </span>

            <strong>
                {value ?? '—'}
            </strong>

        </div>

    );

}


export default function StaffProfile({
    staff,
    type = staff.type
}) {

    return (

        <section

            className="lfm-profile-panel"

            aria-label={
                `${roleSingular(type)} information`
            }

        >

            <div className="lfm-profile-main">

                <h2 className="lfm-profile-name">
                    {staff.name}
                </h2>

                <p className="lfm-profile-designation">
                    {staff.designation || '—'}
                </p>

            </div>


            <div className="lfm-profile-details">

                <ProfileDetail

                    label="Department"

                    value={staff.department || '—'}

                />


                <ProfileDetail

                    label="Branch / School"

                    value={staff.school || '—'}

                />


                <ProfileDetail

                    label="Email ID"

                    value={staff.email || '—'}

                />


                <ProfileDetail

                    label="Courses Assigned"

                    value={staff.coursecount ?? 0}

                />

            </div>

        </section>

    );

}