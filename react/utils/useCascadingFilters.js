import { useEffect } from 'react';

import {
    cascadingState
} from './cascadingFilters.js';


export function useCascadingFilters(

    query,

    setQuery,

    definitions,

    find,

    ready = true,

    onChange

) {

    const state = cascadingState(

        query,

        definitions,

        find,

        ready

    );


    // Clear invalid selections only after
    // the relevant data has finished loading.

    useEffect(() => {

        if (!ready || !state.changed) {
            return;
        }

        setQuery(previous =>

            previous === query

                ? state.query

                : previous

        );

    });


    return {

        ...state,

        controls: state.controls.map(control => ({

            ...control,

            onChange: value => {

                if (onChange) {

                    onChange(control.key, value);

                } else {

                    setQuery(previous => ({

                        ...previous,

                        [control.key]: value,

                        ...(
                            'page' in previous
                                ? { page: 0 }
                                : {}
                        )

                    }));

                }

            }

        }))

    };

}
