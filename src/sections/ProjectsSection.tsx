import { UiText, FieldText } from "../text/Typography";
import { ArrowUpRight, Expand } from "lucide-react";
import type { Project } from "../types";
import { asset } from "../lib";
import { SectionHeading } from "../components/SectionHeading";
import { MediaImage, EmptyImage } from "../components/MediaImage";
import {
  ProjectAssociation,
  type AssociationData,
} from "../components/ProjectAssociation";
import type { SectionEditingProps } from "./types";
import { SectionNumber } from "./SectionNumber";
import "../styles/expansion.css";

interface ProjectsSectionProps extends SectionEditingProps {
  projects: Project[];
  onProject: (id: string) => void;
  associationData?: AssociationData;
}

export function ProjectsSection({
  projects,
  samples,
  editButton,
  number = "03",
  onProject,
  associationData,
}: ProjectsSectionProps) {
  return (
    <section id="university-projects" className="section">
      <SectionHeading
        number={<SectionNumber name="number03" number={number} />}
        title={<UiText name="universityProjects" />}
        description={<UiText name="projectsNote" />}
        edit={editButton("projects")}
      />
      <div className="section-note">
        <span>
          <UiText name="projectsIntro" />
        </span>
        {projects.some((project) => !project.doNotExpand) && (
          <span className="mono">
            <Expand size={12} /> <UiText name="projectsHint" />
          </span>
        )}
      </div>
      {[...new Set([2026, 2025, 2024, 2023, ...projects.map((p) => p.year)])]
        .sort((a, b) => b - a)
        .map((year) => (
          <div className="project-year" key={year}>
            <div className="year-heading">
              <h3>
                <UiText name="projectYear" values={{ year }} />
              </h3>
              <span />
              <span className="mono">
                <UiText
                  name="projectCount"
                  values={{
                    count: String(
                      projects.filter((p) => p.year === year).length,
                    ).padStart(2, "0"),
                  }}
                />
              </span>
            </div>
            <div className="project-grid">
              {projects
                .filter((p) => p.year === year)
                .map((project) => {
                  const Tile = project.doNotExpand ? "article" : "button";
                  return (
                    <Tile
                      className={`project-tile${project.doNotExpand ? " is-static" : ""}`}
                      key={project.id}
                      onClick={
                        project.doNotExpand
                          ? undefined
                          : () => onProject(project.id)
                      }
                    >
                      <div className="project-thumbnail">
                        {(samples || !project.coverSample) && project.cover ? (
                          <MediaImage
                            src={asset(project.cover)}
                            placeholder={!!project.coverSample}
                            alt={`${project.title}${project.coverSample ? " — illustrative engineering drawing" : " cover"}`}
                            loading="lazy"
                          />
                        ) : (
                          <span className="pending-media">
                            <EmptyImage />
                          </span>
                        )}
                        {!project.doNotExpand && (
                          <span className="tile-expand">
                            <Expand size={17} />
                          </span>
                        )}
                        {(project.sample ||
                          (project.coverSample && samples)) && (
                          <span className="thumbnail-label">
                            <UiText
                              name={
                                project.sample
                                  ? "sampleProject"
                                  : "illustrativePreview"
                              }
                            />
                          </span>
                        )}
                      </div>
                      <div className="project-caption">
                        <div>
                          <h4>
                            <FieldText
                              object={project}
                              field="title"
                              keepAccessible={!project.doNotExpand}
                              accessibleFallback="Open project details"
                            />
                          </h4>
                          <p className="mono">
                            <FieldText object={project} field="category" />
                          </p>
                          <ProjectAssociation
                            project={project}
                            data={associationData}
                            samples={samples}
                            compact
                          />
                        </div>
                        {!project.doNotExpand && <ArrowUpRight size={17} />}
                      </div>
                    </Tile>
                  );
                })}
            </div>
            {projects.filter((p) => p.year === year).length === 0 && (
              <p className="muted">
                <UiText name="projectsToBeAdded" />
              </p>
            )}
          </div>
        ))}
    </section>
  );
}
