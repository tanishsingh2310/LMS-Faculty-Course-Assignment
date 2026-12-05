import { useState, useEffect } from 'react';


// Navigate to another page.

export function navigate(path) {

    window.location.hash = path;

}


// Get the current application route.

export function useRoute() {

    const [route, setRoute] = useState(

        window.location.hash.slice(1) || '/'

    );


    useEffect(() => {

        const handleRouteChange = () => {

            setRoute(

                window.location.hash.slice(1) || '/'

            );

        };


        window.addEventListener(

            'hashchange',

            handleRouteChange

        );


        return () => {

            window.removeEventListener(

                'hashchange',

                handleRouteChange

            );

        };

    }, []);


    return route;

}