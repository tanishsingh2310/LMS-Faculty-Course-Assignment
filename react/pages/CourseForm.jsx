import React, {
    useState,
    useEffect,
    useRef
} from 'react';

import {
    BookOpen,
    ImagePlus,
    Image,
    Plus,
    Save,
    X
} from 'lucide-react';

import Breadcrumb from '../components/Breadcrumb';
import ActionDialog from '../components/ActionDialog';

import AcademicFilters from '../components/AcademicFilters';

import { navigate } from '../utils/navigation';

import { cataloguePath } from '../utils/catalogueRoutes';

import {
    MAX_OVERVIEW_LENGTH,
    validateOverview
} from '../utils/courseOverview';

import './CourseOverview.css';


// ==================================================
// CREATE / EDIT COURSE FORM
// ==================================================

export default function CourseForm({

    api,
    id = null,
    initialYearId = '',
    initialSemesterId = '',
    initialArchived = false

}) {

    const editing = Boolean(id);

    const title = editing
        ? 'Edit Course'
        : 'Create Course';

    const fileInputRef = useRef(null);


    // ==================================================
    // COMPONENT STATE
    // ==================================================

    const [years, setYears] = useState([]);

    const [yearId, setYearId] = useState('');

    const [semesterId, setSemesterId] = useState('');

    const [categories, setCategories] = useState([]);

    const [categoryId, setCategoryId] = useState('');

    const [fullname, setFullname] = useState('');

    const [overview, setOverview] = useState('');

    const [existingImage, setExistingImage] = useState('');

    const [image, setImage] = useState(null);

    const [imagePreview, setImagePreview] = useState('');

    const [archived, setArchived] = useState(false);

    const [loading, setLoading] = useState(true);

    const [categoryLoading, setCategoryLoading] =
        useState(false);

    const [saving, setSaving] = useState(false);

    const [loadError, setLoadError] = useState('');

    const [categoryError, setCategoryError] = useState('');

    const [error, setError] = useState('');


    // ==================================================
    // LOAD INITIAL DATA
    // ==================================================

    useEffect(() => {

        let active = true;

        setLoading(true);

        setLoadError('');

        Promise.all([

            api('academic'),

            editing

                ? api('cataloguecourse', { id })

                : Promise.resolve(null)

        ])

            .then(([academic, course]) => {

                if (!active) return;

                setYears(academic.years);


                // Load existing course for editing.

                if (course) {

                    setYearId(String(course.yearid));

                    setSemesterId(String(course.semesterid));

                    setCategoryId(String(course.categoryid));

                    setFullname(course.fullname);

                    setOverview(course.overview || '');

                    setExistingImage(course.imageurl || '');

                    setArchived(!course.active);

                    return;
                }


                // Select the academic year.

                const selectedYear =

                    academic.years.find(
                        year => String(year.id)
                            === String(initialYearId)
                    )

                    || academic.years.find(
                        year => Number(year.id)
                            === Number(academic.currentyearid)
                    );


                setYearId(

                    selectedYear

                        ? String(selectedYear.id)

                        : ''

                );


                // Select the semester when provided.

                const selectedSemester =

                    selectedYear?.semesters.find(
                        semester => String(semester.id)
                            === String(initialSemesterId)
                    );


                setSemesterId(

                    selectedSemester

                        ? String(selectedSemester.id)

                        : ''

                );

            })

            .catch(err => {

                if (active) {

                    setLoadError(err.message);

                }

            })

            .finally(() => {

                if (active) {

                    setLoading(false);

                }

            });


        return () => {

            active = false;

        };

    }, [
        api,
        id,
        editing,
        initialYearId,
        initialSemesterId
    ]);


    // ==================================================
    // FETCH MOODLE CATEGORIES
    // ==================================================

    useEffect(() => {

        if (!yearId || !semesterId) {

            setCategories([]);

            setCategoryLoading(false);

            setCategoryError('');

            return;

        }


        let active = true;

        setCategories([]);

        setCategoryLoading(true);

        setCategoryError('');


        api('categories', {

            yearid: Number(yearId),

            semesterid: Number(semesterId)

        })

            .then(data => {

                if (active) {

                    setCategories(data.categories);

                }

            })

            .catch(err => {

                if (active) {

                    setCategoryError(err.message);

                }

            })

            .finally(() => {

                if (active) {

                    setCategoryLoading(false);

                }

            });


        return () => {

            active = false;

        };

    }, [api, yearId, semesterId]);


    // ==================================================
    // LOCAL IMAGE PREVIEW
    // ==================================================

    useEffect(() => {

        if (!image) {

            setImagePreview('');

            return;

        }


        const url = URL.createObjectURL(image);

        setImagePreview(url);


        return () => {

            URL.revokeObjectURL(url);

        };

    }, [image]);


    // ==================================================
    // IMAGE SELECTION
    // ==================================================

    function handleImageChange(event) {

        const file = event.target.files?.[0];

        setError('');

        if (!file) return;


        // Validate image extension.

        if (!file.name.toLowerCase().endsWith('.png')) {

            setError('Only PNG images are supported.');

            event.target.value = '';

            return;

        }


        // Validate image size.

        if (
            !file.size
            || file.size > 5 * 1024 * 1024
        ) {

            setError(
                'Course image is empty or exceeds 5 MB.'
            );

            event.target.value = '';

            return;

        }


        setImage(file);

    }


    // ==================================================
    // REMOVE SELECTED IMAGE
    // ==================================================

    function removeImageSelection() {

        setImage(null);

        setError('');

        if (fileInputRef.current) {

            fileInputRef.current.value = '';

        }

    }


    // ==================================================
    // SELECTED COURSE INFORMATION
    // ==================================================

    const selectedCategory = categories.find(

        category => String(category.id) === categoryId

    );


    const imageSource = imagePreview || existingImage;


    const overviewValid =

        overview.trim().length > 0

        && overview.length <= MAX_OVERVIEW_LENGTH;


    const backPath = cataloguePath(

        initialYearId || yearId,

        initialSemesterId || semesterId,

        initialArchived || archived

    );


    // ==================================================
    // CREATE / UPDATE VIRTUAL COURSE
    // ==================================================

    const writable = years.find(y=>String(y.id)===yearId)?.cataloguewritable === true;

    async function handleSubmit(event) {

        event.preventDefault();

        if (saving) return;
        if (!writable) {setError('This academic year is read-only.');return;}

        setError('');


        // Validate academic year and semester.

        if (!yearId || !semesterId) {

            setError(
                'Select an academic year and semester.'
            );

            return;

        }


        // Validate selected category.

        if (!selectedCategory || categoryLoading) {

            setError(
                'Select a valid LearningPlex category.'
            );

            return;

        }


        // Validate course full name.

        if (
            !fullname.trim()
            || fullname.trim().length > 254
        ) {

            setError(
                'Enter a course full name of up to 254 characters.'
            );

            return;

        }


        // Validate course overview.

        let cleanOverview;

        try {

            cleanOverview = validateOverview(overview);

        } catch (err) {

            setError(err.message);

            return;

        }


        // Image is required when creating a new course.

        if (!editing && !image) {

            setError(
                'Upload a course image.'
            );

            return;

        }


        setSaving(true);


        try {

            const response = await api(

                'savecatalogue',

                {

                    id: id || 0,

                    yearid: Number(yearId),

                    semesterid: Number(semesterId),

                    categoryid: Number(categoryId),

                    fullname: fullname.trim(),

                    overview: cleanOverview,

                    image

                }

            );


            const course = response.course;


            // Return to the catalogue with academic filters.

            navigate(

                cataloguePath(

                    course.yearid,

                    course.semesterid,

                    initialArchived || !course.active

                )

            );

        } catch (err) {

            setError(err.message);

        } finally {

            setSaving(false);

        }

    }


    // ==================================================
    // PAGE UI
    // ==================================================

    return (

        <>

            <Breadcrumb

                title={title}

                backPath={backPath}

            />


            {/* Page heading */}

            <header className="lfm-page-header">

                <h1>{title}</h1>

                <p>

                    {editing

                        ? 'Update the reusable virtual course information.'

                        : 'Create a virtual course for future instructor assignments.'

                    }

                </p>

            </header>


            {/* Loading state */}

            {loading && (

                <div className="lfm-loading" role="status">

                    <span

                        className="spinner-border spinner-border-sm"

                        aria-hidden="true"

                    />

                    Loading course information...

                </div>

            )}


            {/* Initial loading error */}

            {loadError && (

                <div

                    className="alert alert-danger"

                    role="alert"

                >

                    {loadError}

                </div>

            )}


            {/* Course form */}

            {!loading && !loadError && (

                <form

                    className="lfm-course-form"

                    onSubmit={handleSubmit}

                >


                    {/* Academic year and semester selection */}

                    <AcademicFilters

                        years={years}

                        yearId={yearId}

                        semesterId={semesterId}

                        disabled={saving}
                        disableYear={editing}

                        onYearChange={value => {

                            setYearId(value);

                            setSemesterId('');

                            setCategoryId('');

                            setCategories([]);

                            setError('');

                        }}

                        onSemesterChange={value => {

                            setSemesterId(value);

                            setCategoryId('');

                            setCategories([]);

                            setError('');

                        }}

                    />


                    {/* Course information panel */}

                    <section className="lfm-assignment-panel">


                        <div className="lfm-academic-heading">

                            <div className="lfm-academic-icon">

                                <BookOpen size={25} />

                            </div>


                            <div>

                                <h2>Course Information</h2>

                                <p>

                                    Enter the virtual course details.

                                </p>

                            </div>

                        </div>


                        {/* Archived course notice */}

                        {archived && (

                            <div className="alert alert-warning">

                                This course is archived. Editing it

                                will not automatically restore it.

                            </div>

                        )}


                        {/* Editing information */}

                        {editing && (

                            <div className="alert alert-info">

                                Changes to the virtual course name,

                                overview, category and image apply

                                to future assignments only.

                                Existing LearningPlex courses will not

                                be modified.

                            </div>

                        )}


                        {error && (
                            <ActionDialog title="Check Course Details" onClose={() => setError('')} error={error} />
                        )}

                        {/* Category loading errors */}

                        {categoryError && (

                            <div

                                className="alert alert-danger"

                                role="alert"

                            >

                                {categoryError}

                            </div>

                        )}


                        <div className="lfm-form-fields">


                            {/* ============================== */}
                            {/* COURSE CATEGORY                */}
                            {/* ============================== */}

                            <div className="lfm-form-field">

                                <label htmlFor="lfm-course-category">

                                    Course Category *

                                </label>


                                <select

                                    id="lfm-course-category"

                                    className="form-select"

                                    value={categoryId}

                                    required

                                    disabled={

                                        saving || !writable

                                        || !semesterId

                                        || categoryLoading

                                    }

                                    onChange={event =>

                                        setCategoryId(
                                            event.target.value
                                        )

                                    }

                                >

                                    <option value="">

                                        {categoryLoading

                                            ? 'Loading categories...'

                                            : 'Select Course Category'

                                        }

                                    </option>


                                    {categories.map(category => (

                                        <option

                                            key={category.id}

                                            value={category.id}

                                        >

                                            {category.path}

                                        </option>

                                    ))}

                                </select>


                                <small className="text-muted">

                                    Select an existing LearningPlex category.

                                </small>

                            </div>


                            {/* ============================== */}
                            {/* COURSE FULL NAME               */}
                            {/* ============================== */}

                            <div className="lfm-form-field">

                                <label htmlFor="lfm-course-fullname">

                                    Course Full Name *

                                </label>


                                <input

                                    id="lfm-course-fullname"

                                    type="text"

                                    className="form-control"

                                    placeholder="Enter course full name"

                                    value={fullname}

                                    required

                                    maxLength={254}

                                    disabled={saving || !writable}

                                    onChange={event =>

                                        setFullname(
                                            event.target.value
                                        )

                                    }

                                />

                            </div>


                            {/* ============================== */}
                            {/* COURSE OVERVIEW                */}
                            {/* ============================== */}

                            <div className="lfm-form-field">

                                <label htmlFor="lfm-course-overview">

                                    Course Overview *

                                </label>


                                <textarea

                                    id="lfm-course-overview"

                                    className="
                                        form-control
                                        lfm-overview-input
                                    "

                                    placeholder="Enter the course overview..."

                                    value={overview}

                                    required

                                    rows={6}

                                    maxLength={MAX_OVERVIEW_LENGTH}

                                    disabled={saving || !writable}

                                    aria-describedby="lfm-overview-help"

                                    onChange={event =>

                                        setOverview(
                                            event.target.value
                                        )

                                    }

                                />


                                <div className="lfm-overview-field-footer">

                                    <small

                                        id="lfm-overview-help"

                                        className="text-muted"

                                    >

                                        This overview will be included

                                        in the summary of every newly

                                        generated LearningPlex course.

                                    </small>


                                    <span className="lfm-character-count">

                                        {overview.length.toLocaleString()}

                                        {' / '}

                                        {MAX_OVERVIEW_LENGTH.toLocaleString()}

                                    </span>

                                </div>

                            </div>


                            {/* ============================== */}
                            {/* COURSE IMAGE                   */}
                            {/* ============================== */}

                            <div className="lfm-form-field">

                                <label htmlFor="lfm-course-image">

                                    Course Image

                                    {!editing && ' *'}

                                </label>


                                <div className="lfm-image-upload">


                                    {/* Image preview */}

                                    {imageSource ? (

                                        <div className="lfm-image-preview">

                                            <img

                                                src={imageSource}

                                                alt="Course image preview"

                                            />

                                        </div>

                                    ) : (

                                        <div className="lfm-image-placeholder">

                                            <ImagePlus size={42} />

                                            <strong>

                                                Choose a course image

                                            </strong>

                                            <span>

                                                PNG format · Maximum 5 MB

                                            </span>

                                        </div>

                                    )}


                                    {/* Image actions */}

                                    <div className="lfm-image-actions">

                                        <button

                                            type="button"

                                            className="
                                                btn
                                                btn-outline-secondary
                                                lfm-inline-button
                                            "

                                            disabled={saving || !writable}

                                            onClick={() =>

                                                fileInputRef.current?.click()

                                            }

                                        >

                                            <Image size={17} />

                                            {imageSource

                                                ? 'Change Image'

                                                : 'Browse Files'

                                            }

                                        </button>


                                        {image && (

                                            <button

                                                type="button"

                                                className="
                                                    btn
                                                    btn-outline-secondary
                                                    lfm-inline-button
                                                "

                                                disabled={saving || !writable}

                                                onClick={removeImageSelection}

                                            >

                                                <X size={17} />

                                                Remove Selection

                                            </button>

                                        )}

                                    </div>


                                    {/* Hidden image input */}

                                    <input

                                        ref={fileInputRef}

                                        id="lfm-course-image"

                                        type="file"

                                        className="lfm-file-input"

                                        accept=".png,image/png"

                                        disabled={saving || !writable}

                                        onChange={handleImageChange}

                                    />


                                    {/* Selected image information */}

                                    {image && (

                                        <p className="lfm-image-filename">

                                            {image.name}

                                            {' · '}

                                            {Math.ceil(image.size / 1024)}

                                            {' KB'}

                                        </p>

                                    )}

                                </div>


                                {editing && (

                                    <small className="text-muted">

                                        Leave the image unchanged if

                                        no replacement is required.

                                    </small>

                                )}

                            </div>

                        </div>


                        {/* ============================== */}
                        {/* FORM FOOTER                    */}
                        {/* ============================== */}

                        <div className="lfm-form-footer">

                            <button

                                type="button"

                                className="btn btn-outline-secondary"

                                disabled={saving}

                                onClick={() => navigate(backPath)}

                            >

                                Cancel

                            </button>


                            <button

                                type="submit"

                                className="
                                    btn
                                    btn-primary
                                    lfm-inline-button
                                "

                                disabled={

                                    saving || !writable

                                    || categoryLoading

                                    || !selectedCategory

                                    || !fullname.trim()

                                    || !overviewValid

                                    || (!editing && !image)

                                }

                            >

                                {saving ? (

                                    <>

                                        <span

                                            className="
                                                spinner-border
                                                spinner-border-sm
                                            "

                                            aria-hidden="true"

                                        />

                                        Saving Course...

                                    </>

                                ) : (

                                    <>

                                        {editing

                                            ? <Save size={18} />

                                            : <Plus size={18} />

                                        }


                                        {editing

                                            ? 'Save Changes'

                                            : 'Create Course'

                                        }

                                    </>

                                )}

                            </button>

                        </div>

                    </section>

                </form>

            )}

        </>

    );

}