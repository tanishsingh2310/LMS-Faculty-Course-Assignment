export function cascadingState(
    query,
    definitions,
    find,
    ready = true
) {

    const effective = { ...query };


    // Validate the selected filters against
    // the complete available dataset.

    if (ready) {

        for (const d of definitions) {

            effective[d.key] = d.all;

        }


        for (const d of definitions) {

            const value = query[d.key] ?? d.all;

            if (
                value !== d.all &&
                find({
                    ...effective,
                    [d.key]: value
                }).length
            ) {

                effective[d.key] = value;

            }

        }

    }


    const changed = definitions.some(

        d => effective[d.key] !== query[d.key]

    );


    if (changed && 'page' in effective) {

        effective.page = 0;

    }


    // Generate each dropdown from records
    // matching every other selected filter.

    const controls = definitions.map(d => {

        const pool = find({

            ...effective,

            [d.key]: d.all

        });


        const options = typeof d.options === 'function'

            ? d.options(pool)

            : d.options.filter(o =>

                o.value === d.all

                || find({

                    ...effective,

                    [d.key]: o.value

                }).length > 0

            );


        return {

            key: d.key,

            label: d.label,

            value: effective[d.key],

            options

        };

    });


    return {

        query: effective,

        changed,

        controls,

        result: find(effective)

    };

}
