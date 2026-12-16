import { Expand } from "lucide-react";
import type { CustomEntry, Photo, Resource } from "../types";
import { asset, readable, visible } from "../lib";
import { FieldText, UiText, useDerivedText } from "../text/Typography";
import { MediaImage, EmptyImage } from "./MediaImage";
import { ResourceList } from "./ResourceList";
import { ProjectContentBlocks } from "./ProjectDetails";
import "../styles/custom-sections.css";

export default function CustomEntryDetails({
  entry,
  samples,
  onDocument,
  onPhotos,
  onExternal,
}: {
  entry: CustomEntry;
  samples: boolean;
  onDocument: (resource: Resource) => void;
  onPhotos: (photos: Photo[], index?: number) => void;
  onExternal: (name: string, url: string) => void;
}) {
  const deriveText = useDerivedText();
  const images = visible(entry.images, samples);
  const resources = visible(entry.resources, samples);
  return (
    <div className="custom-entry-detail">
      <div className="custom-entry-overview">
        <div>
          <h3>
            <FieldText object={entry} field="title" />
          </h3>
          {readable(entry.description, samples) && (
            <p>
              <FieldText object={entry} field="description" />
            </p>
          )}
          {readable(entry.acquiredHow, samples) && (
            <>
              <h4>
                <UiText name="acquiredHowLabel" />
              </h4>
              <p>
                <FieldText object={entry} field="acquiredHow" />
              </p>
            </>
          )}
        </div>
        {entry.thumbnail && (samples || !entry.thumbnailSample) ? (
          <button
            className="custom-entry-cover"
            aria-label={!entry.title.trim() ? "Expand entry image" : undefined}
            onClick={() =>
              onPhotos([
                deriveText(
                  {
                    id: entry.id,
                    src: entry.thumbnail,
                    alt: entry.title,
                    caption: entry.title,
                    sample: entry.thumbnailSample,
                  },
                  entry,
                  {
                    caption: "title",
                    alt: "title",
                    src: "thumbnail",
                    sample: "thumbnailSample",
                  },
                ),
              ])
            }
          >
            <MediaImage
              src={asset(entry.thumbnail)}
              alt={entry.title}
              placeholder={!!entry.thumbnailSample}
            />
            <Expand size={17} />
          </button>
        ) : (
          <div className="custom-entry-cover">
            <EmptyImage />
          </div>
        )}
      </div>
      {images.length > 0 && (
        <div className="custom-entry-images">
          <h4>
            <UiText name="entryImages" />
          </h4>
          <div className="block-gallery">
            {images.map((photo, index) => (
              <button
                key={photo.id}
                onClick={() => onPhotos(images, index)}
                aria-label={
                  !photo.alt.trim()
                    ? photo.caption?.trim() || "Expand photograph"
                    : undefined
                }
              >
                <MediaImage
                  src={asset(photo.src)}
                  alt={photo.alt}
                  placeholder={!!photo.sample}
                  loading="lazy"
                />
                <span>
                  <FieldText object={photo} field="caption" keepAccessible />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {resources.length > 0 && (
        <div className="custom-entry-resources">
          <h4>
            <UiText name="supportingMaterials" />
          </h4>
          <ResourceList resources={resources} onOpen={onDocument} />
        </div>
      )}
      <ProjectContentBlocks
        blocks={entry.blocks}
        samples={samples}
        onDocument={onDocument}
        onPhotos={onPhotos}
        onExternal={onExternal}
      />
    </div>
  );
}
