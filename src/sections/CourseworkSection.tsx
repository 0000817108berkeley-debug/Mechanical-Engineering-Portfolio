import { UiText, FieldText } from "../text/Typography";
import { FileText } from "lucide-react";
import type { Course, PortfolioData, Semester } from "../types";
import { visible } from "../lib";
import { SectionHeading } from "../components/SectionHeading";
import type { SectionEditingProps } from "./types";
import { SectionNumber } from "./SectionNumber";
import "../styles/course-categories.css";
import "../styles/expansion.css";

export function CourseGradeLabel({
  grade,
  hideGrade,
  course,
}: {
  grade?: Course["grade"];
  hideGrade?: boolean;
  course?: Course;
}) {
  if (!grade || hideGrade !== false) return null;
  const group = grade.startsWith("A")
    ? "a"
    : grade.startsWith("B")
      ? "b"
      : grade.startsWith("C")
        ? "c"
        : grade.startsWith("D")
          ? "d"
          : grade === "P"
            ? "pass"
            : "fail";
  const label = <UiText name="gradeValue" values={{ grade }} />;
  return (
    <span
      className={`course-grade course-grade--${group}`}
      aria-label={`Grade ${grade}`}
    >
      {course ? (
        <FieldText object={course} field="grade">
          {label}
        </FieldText>
      ) : (
        label
      )}
    </span>
  );
}

export function CourseCategoryLabels({
  categories,
}: {
  categories?: Course["categories"];
}) {
  if (!categories || !Object.values(categories).some(Boolean)) return null;
  return (
    <span className="course-category-labels">
      {categories.humanities && (
        <span className="course-category humanities">
          <UiText name="humanities" />
        </span>
      )}
      {categories.coreTechnical && (
        <span className="course-category core-technical">
          <UiText name="coreTechnical" />
        </span>
      )}
      {categories.technicalElective && (
        <span className="course-category technical-elective">
          <UiText name="technicalElective" />
        </span>
      )}
    </span>
  );
}

interface CourseworkSectionProps extends SectionEditingProps {
  data: Pick<PortfolioData, "semesters">;
  onCourse: (course: Course, semester: Semester) => void;
}

export function CourseworkSection({
  data,
  samples,
  editButton,
  number = "04",
  onCourse,
}: CourseworkSectionProps) {
  return (
    <section id="coursework" className="section">
      <SectionHeading
        number={<SectionNumber name="number04" number={number} />}
        title={<UiText name="coursework" />}
        description={<UiText name="courseworkNote" />}
        edit={editButton("semesters")}
      />
      <div className="coursework-legend">
        <span>
          <i className="status-dot completed" />
          <UiText name="courseCompleted" />
        </span>
        <span>
          <i className="status-dot in-progress" />
          <UiText name="courseInProgress" />
        </span>
        <span>
          <i className="status-dot planned" />
          <UiText name="coursePlanned" />
        </span>
      </div>
      <div className="semester-list">
        {visible(data.semesters, samples).map((semester) => (
          <div className="semester-row" key={semester.id}>
            <div className="semester-label">
              <h3>
                <FieldText object={semester} field="label" />
              </h3>
              <span className="mono">
                <FieldText object={semester} field="level" />
              </span>
            </div>
            <div className="course-row">
              {visible(semester.courses, samples).map((course) => {
                const Tile = course.doNotExpand ? "div" : "button";
                return (
                  <Tile
                    className={`course-block${course.doNotExpand ? " is-static" : ""}`}
                    key={course.id}
                    onClick={
                      course.doNotExpand
                        ? undefined
                        : () => onCourse(course, semester)
                    }
                  >
                    <span className="course-code mono">
                      <FieldText
                        object={course}
                        field="code"
                        keepAccessible={!course.doNotExpand}
                        accessibleFallback="Open course details"
                      />
                      <i
                        className={`status-dot ${course.status.replace(" ", "-")}`}
                        aria-label={course.status}
                      />
                    </span>
                    <span className="course-title">
                      <FieldText
                        object={course}
                        field="title"
                        keepAccessible={!course.doNotExpand}
                      />
                    </span>
                    <span className="course-classification">
                      <CourseCategoryLabels categories={course.categories} />
                      <CourseGradeLabel
                        grade={course.grade}
                        hideGrade={course.hideGrade}
                        course={course}
                      />
                    </span>
                    <span className="course-bottom">
                      <FieldText object={course} field="status">
                        <UiText
                          name={
                            course.sample
                              ? "sampleCourse"
                              : course.status === "completed"
                                ? "courseCompleted"
                                : course.status === "planned"
                                  ? "coursePlanned"
                                  : "courseInProgress"
                          }
                        />
                      </FieldText>
                      {!course.doNotExpand &&
                        visible(course.resources, samples).length > 0 && (
                          <FileText
                            size={12}
                            aria-label="Materials available"
                          />
                        )}
                    </span>
                  </Tile>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
