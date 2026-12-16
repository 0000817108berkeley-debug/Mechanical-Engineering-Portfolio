import { UiText, FieldText } from "../text/Typography";
import { ArrowUpRight, MapPin, Maximize2 } from "lucide-react";
import type { PortfolioData, Work } from "../types";
import { asset, readable, visible } from "../lib";
import { SectionHeading } from "../components/SectionHeading";
import { MediaImage } from "../components/MediaImage";
import type { SectionEditingProps } from "./types";
import { SectionNumber } from "./SectionNumber";
import "../styles/work-history.css";
import "../styles/expansion.css";

interface WorkHistorySectionProps extends SectionEditingProps {
  data: Pick<PortfolioData, "work">;
  onWork: (work: Work) => void;
}

export function WorkHistorySection({
  data,
  samples,
  editButton,
  number = "02",
  onWork,
}: WorkHistorySectionProps) {
  return (
    <section id="work-history" className="section">
      <SectionHeading
        number={<SectionNumber name="number02" number={number} />}
        title={<UiText name="workHistory" />}
        description={<UiText name="workNote" />}
        edit={editButton("work")}
      />
      <div className="work-table">
        {visible(data.work, samples).map((work) => (
          <article
            key={work.id}
            className={`work-row${work.doNotExpand ? " is-static" : ""}`}
            aria-labelledby={`work-title-${work.id}`}
          >
            {!work.doNotExpand && (
              <button
                type="button"
                className="work-expand-button"
                aria-label={`Expand ${work.organization} work experience`}
                onClick={() => onWork(work)}
              >
                <span className="work-expand-indicator" aria-hidden="true">
                  <UiText name="viewExperience" keepAccessible />{" "}
                  <Maximize2 size={13} />
                </span>
              </button>
            )}
            <div className="work-logo">
              {
                <MediaImage
                  loading="lazy"
                  src={
                    (samples || !work.logoSample) && work.logo
                      ? asset(work.logo)
                      : ""
                  }
                  placeholder={!!work.logoSample}
                  alt={`${work.organization}${work.logoSample ? " — placeholder wordmark" : ""}`}
                />
              }
            </div>
            <div className="work-content">
              <div className="work-topline">
                <h3 id={`work-title-${work.id}`}>
                  <FieldText object={work} field="organization" />
                </h3>
                <span className="mono">
                  <FieldText object={work} field="dates" />
                </span>
              </div>
              <div className="work-role">
                <span>
                  <FieldText object={work} field="role" />
                </span>
                <span>
                  <MapPin size={12} />
                  <FieldText object={work} field="location" />
                </span>
              </div>
              {readable(work.description, samples) && (
                <p>
                  <FieldText object={work} field="description" />
                </p>
              )}
              <ul>
                {work.bullets.map(
                  (bullet, i) =>
                    readable(bullet, samples) && (
                      <li key={i}>
                        <FieldText object={work} field={["bullets", i]}>
                          {bullet}
                        </FieldText>
                      </li>
                    ),
                )}
              </ul>
              {!work.doNotExpand &&
                visible(work.resources, samples).length > 0 && (
                  <button className="text-link" onClick={() => onWork(work)}>
                    <UiText name="supportingMaterials" keepAccessible />{" "}
                    <ArrowUpRight size={14} />
                  </button>
                )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
