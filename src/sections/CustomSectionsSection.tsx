import { Expand } from "lucide-react";
import type { CustomEntry, CustomSection } from "../types";
import { asset, visible } from "../lib";
import { customSectionAnchor } from "../content/custom-sections";
import { FieldText, UiText } from "../text/Typography";
import { SectionHeading } from "../components/SectionHeading";
import { MediaImage, EmptyImage } from "../components/MediaImage";
import type { SectionEditingProps } from "./types";
import "../styles/custom-sections.css";

interface CustomSectionsSectionProps extends SectionEditingProps {
  sections: CustomSection[];
  onEntry: (section: CustomSection, entry: CustomEntry) => void;
  startNumber?: number;
}

export function CustomSectionsSection({
  sections,
  samples,
  editButton,
  onEntry,
  startNumber = 6,
}: CustomSectionsSectionProps) {
  return (
    <>
      {visible(sections, samples).map((section, index) => (
        <section
          id={customSectionAnchor(section)}
          className="section custom-section"
          key={section.id}
        >
          <SectionHeading
            number={
              <UiText
                name="customSectionNumber"
                values={{
                  number: String(startNumber + index).padStart(2, "0"),
                }}
              />
            }
            title={<FieldText object={section} field="title" />}
            description={
              section.description ? (
                <FieldText object={section} field="description" />
              ) : undefined
            }
            edit={editButton("customSections")}
          />
          <div className="custom-entry-grid">
            {visible(section.entries, samples).map((entry) => {
              const Tile = entry.doNotExpand ? "article" : "button";
              return (
                <Tile
                  key={entry.id}
                  className={`custom-entry-tile${entry.doNotExpand ? " is-static" : ""}`}
                  aria-label={
                    !entry.doNotExpand && !entry.title.trim()
                      ? "Open entry details"
                      : undefined
                  }
                  onClick={
                    entry.doNotExpand
                      ? undefined
                      : () => onEntry(section, entry)
                  }
                >
                  <span className="custom-entry-thumbnail">
                    {entry.thumbnail && (samples || !entry.thumbnailSample) ? (
                      <MediaImage
                        src={asset(entry.thumbnail)}
                        alt={entry.title}
                        placeholder={!!entry.thumbnailSample}
                        loading="lazy"
                      />
                    ) : (
                      <EmptyImage />
                    )}
                    {!entry.doNotExpand && (
                      <span className="tile-expand">
                        <Expand size={15} />
                      </span>
                    )}
                  </span>
                  <span className="custom-entry-title">
                    <FieldText
                      object={entry}
                      field="title"
                      keepAccessible={!entry.doNotExpand}
                      accessibleFallback="Open entry details"
                    />
                  </span>
                </Tile>
              );
            })}
          </div>
          {!visible(section.entries, samples).length && (
            <p className="muted custom-section-empty">
              <UiText name="customSectionEmpty" />
            </p>
          )}
        </section>
      ))}
    </>
  );
}
