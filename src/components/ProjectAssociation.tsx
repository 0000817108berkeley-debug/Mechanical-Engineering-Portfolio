import type { PortfolioData, Project } from "../types";
import { readable, visible } from "../lib";
import { FieldText, UiText } from "../text/Typography";
import { MetadataSeparator } from "./MetadataSeparator";
import "../styles/project-association.css";

export type AssociationData = Pick<PortfolioData, "work" | "semesters">;

export function ProjectAssociation({
  project,
  data,
  samples,
  compact = false,
}: {
  project: Project;
  data?: AssociationData;
  samples: boolean;
  compact?: boolean;
}) {
  const association = project.association;
  if (!association) return null;
  let value;
  if (association.type === "manual") {
    if (!readable(association.text || "", samples)) return null;
    value = <FieldText object={association} field="text" />;
  } else if (association.type === "work") {
    const work =
      data &&
      visible(data.work, samples).find(
        (entry) => entry.id === association.referenceId,
      );
    if (!work) return null;
    value = (
      <FieldText object={association} field="referenceId">
        <FieldText object={work} field="organization" />
        {!compact && (
          <>
            <MetadataSeparator />
            <FieldText object={work} field="role" />
          </>
        )}
      </FieldText>
    );
  } else {
    const reference = association.referenceId || "";
    const matches = data
      ? visible(data.semesters, samples).flatMap((semester) =>
          visible(semester.courses, samples).filter(
            (entry) =>
              reference === `${semester.id}::${entry.id}` ||
              (!reference.includes("::") && reference === entry.id),
          ),
        )
      : [];
    const course = matches.length === 1 ? matches[0] : undefined;
    if (!course) return null;
    value = (
      <FieldText object={association} field="referenceId">
        <FieldText object={course} field="code" />
        {!compact && (
          <>
            <MetadataSeparator />
            <FieldText object={course} field="title" />
          </>
        )}
      </FieldText>
    );
  }
  return (
    <span
      className={`project-association${compact ? " project-association--compact" : ""}`}
    >
      <span className="association-label">
        <UiText name="projectAssociationLabel" />
      </span>
      <span className="association-value">{value}</span>
    </span>
  );
}
