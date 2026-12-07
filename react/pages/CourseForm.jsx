import React, { useState, useEffect, useRef } from 'react';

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
    const [categoryLoading, setCategoryLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const [loadError, setLoadError] = useState('');
    const [categoryError, setCategoryError] = useState('');
    const [error, setError] = useState('');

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

                const selectedYear =

                    academic.years.find(

                        year => String(year.id) ===
                            String(initialYearId)

                    )

                    || academic.years.find(

                        year => Number(year.id) ===
                            Number(academic.currentyearid)

                    );

                const selectedSemester =

                    selectedYear?.semesters.find(

                        semester => String(semester.id) ===
                            String(initialSemesterId)

                    )

                    || selectedYear?.semesters.find(

                        semester => Number(semester.id) ===
                            Number(academic.currentsemesterid)

                    );

                setYearId(

                    selectedYear
                        ? String(selectedYear.id)
                        : ''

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

    function handleImageChange(event) {

        const file = event.target.files?.[0];

        setError('');

        if (!file) return;

        if (!file.name.toLowerCase().endsWith('.png')) {

            setError('Only PNG images are supported.');

            event.target.value = '';

            return;
        }

        if (!file.size || file.size > 5 * 1024 * 1024) {

            setError('Course image is empty or exceeds 5 MB.');

            event.target.value = '';

            return;
        }

        setImage(file);

    }

    function removeImageSelection() {

        setImage(null);
        setError('');

        if (fileInputRef.current) {

            fileInputRef.current.value = '';

        }

    }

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

    const writable = years.find(

        year => String(year.id) === yearId

    )?.cataloguewritable === true;

    async function handleSubmit(event) {

        event.preventDefault();

        if (saving) return;

        if (!writable) {

            setError('This academic year is read-only.');

            return;
        }

        setError('');

        if (!yearId || !semesterId) {

            setError('Select an academic year and semester.');

            return;
        }

        if (!selectedCategory || categoryLoading) {

            setError('Select a valid LearningPlex category.');

            return;
        }

        if (
            !fullname.trim()
            || fullname.trim().length > 254
        ) {

            setError('Enter a course full name of up to 254 characters.');

            return;
        }

        let cleanOverview;

        try {

            cleanOverview = validateOverview(overview);

        } catch (err) {

            setError(err.message);

            return;
        }

        if (!editing && !image) {

            setError('Upload a course image.');

            return;
        }

        setSaving(true);

        try {

            const response = await api('savecatalogue', {

                id: id || 0,

                yearid: Number(yearId),

                semesterid: Number(semesterId),

                categoryid: Number(categoryId),

                fullname: fullname.trim(),

                overview: cleanOverview,

                image

            });

            const course = response.course;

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

    return (

        <>

            <Breadcrumb title={title} backPath={backPath} />

            <header className="lfm-page-header">

                <h1>{title}</h1>

                <p>

                    {editing

                        ? 'Update the reusable course catalogue entry information.'

                        : 'Create a course catalogue entry for future instructor assignments.'

                    }

                </p>

            </header>

            {loading && (

                <div className="lfm-loading" role="status">

                    <span
                        className="spinner-border spinner-border-sm"
                        aria-hidden="true"
                    />

                    Loading course information...

                </div>

            )}

            {loadError && (

                <div className="alert alert-danger" role="alert">

                    {loadError}

                </div>

            )}

            {!loading && !loadError && (

                <form
                    className="lfm-course-form"
                    onSubmit={handleSubmit}
                >

                    <AcademicFilters

                        years={years}

                        yearId={yearId}

                        semesterId={semesterId}

                        disabled={saving}

                        disableYear={editing}

                        onYearChange={value => {

                            setYearId(value);

                            const year = years.find(
                                item => String(item.id) === String(value)
                            );

                            const semester = year?.semesters.find(
                                item => item.iscurrent
                            );

                            setSemesterId(
                                semester ? String(semester.id) : ''
                            );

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

                    <section className="lfm-assignment-panel">

                        <div className="lfm-academic-heading">

                            <div className="lfm-academic-icon">

                                <BookOpen size={25} />

                            </div>

                            <div>

                                <h2>Course Information</h2>

                                <p>

                                    Enter the course catalogue entry details.

                                </p>

                            </div>

                        </div>

                        {archived && (

                            <div className="alert alert-warning">

                                This course is archived.
                                Editing it will not automatically restore it.

                            </div>

                        )}

                        {editing && (

                            <div className="alert alert-info">

                                Changes to the course catalogue entry name,
                                overview, category and image apply to future
                                assignments only.

                                Existing LearningPlex courses
                                will not be modified.

                            </div>

                        )}

                        {error && (

                            <ActionDialog

                                title="Check Course Details"

                                onClose={() => setError('')}

                                error={error}

                            />

                        )}

                        {categoryError && (

                            <div className="alert alert-danger" role="alert">

                                {categoryError}

                            </div>

                        )}

                        <div className="lfm-form-fields">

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
                                        saving ||
                                        !writable ||
                                        !semesterId ||
                                        categoryLoading
                                    }

                                    onChange={event =>
                                        setCategoryId(event.target.value)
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
                                        setFullname(event.target.value)
                                    }

                                />

                            </div>

                            <div className="lfm-form-field">

                                <label htmlFor="lfm-course-overview">

                                    Course Overview *

                                </label>

                                <textarea

                                    id="lfm-course-overview"

                                    className="form-control lfm-overview-input"

                                    placeholder="Enter the course overview..."

                                    value={overview}

                                    required

                                    rows={6}

                                    maxLength={MAX_OVERVIEW_LENGTH}

                                    disabled={saving || !writable}

                                    aria-describedby="lfm-overview-help"

                                    onChange={event =>
                                        setOverview(event.target.value)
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

                            <div className="lfm-form-field">

                                <label htmlFor="lfm-course-image">

                                    Course Image

                                    {!editing && ' *'}

                                </label>

                                <div className="lfm-image-upload">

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

                                    <div className="lfm-image-actions">

                                        <button

                                            type="button"

                                            className="btn btn-outline-secondary lfm-inline-button"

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

                                                className="btn btn-outline-secondary lfm-inline-button"

                                                disabled={saving || !writable}

                                                onClick={removeImageSelection}

                                            >

                                                <X size={17} />

                                                Remove Selection

                                            </button>

                                        )}

                                    </div>

                                    <input

                                        ref={fileInputRef}

                                        id="lfm-course-image"

                                        type="file"

                                        className="lfm-file-input"

                                        accept=".png,image/png"

                                        disabled={saving || !writable}

                                        onChange={handleImageChange}

                                    />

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

                                        Leave the image unchanged
                                        if no replacement is required.

                                    </small>

                                )}

                            </div>

                        </div>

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

                                className="btn btn-primary lfm-inline-button"

                                disabled={

                                    saving ||

                                    !writable ||

                                    categoryLoading ||

                                    !selectedCategory ||

                                    !fullname.trim() ||

                                    !overviewValid ||

                                    (!editing && !image)

                                }

                            >

                                {saving ? (

                                    <>

                                        <span

                                            className="spinner-border spinner-border-sm"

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