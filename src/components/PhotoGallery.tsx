import { FieldText, UiText, useCopy } from "../text/Typography";
import type { ReactNode } from "react";
import { Expand } from "lucide-react";
import type { Gallery, Photo } from "../types";
import { asset, readable, visible } from "../lib";
import { MediaImage } from "./MediaImage";

export function PhotoGallery({
  gallery,
  samples,
  onOpen,
  edit,
}: {
  gallery: Gallery;
  samples: boolean;
  onOpen: (photos: Photo[], index: number) => void;
  edit?: ReactNode;
}) {
  const copy = useCopy();
  const photos = visible(gallery.photos, samples);
  return (
    <div className="photo-subsection">
      <div className="subsection-heading">
        <h3>
          <FieldText object={gallery} field="title" />
        </h3>
        {edit}
      </div>
      <p>
        <FieldText object={gallery} field="description">
          {readable(gallery.description, samples)}
        </FieldText>
      </p>
      <div className="photo-grid">
        {photos.map((photo, index) => (
          <button
            className="gallery-photo"
            key={photo.id}
            onClick={() => onOpen(photos, index)}
            aria-label={
              copy("expandPhotograph", { description: photo.alt }) ||
              photo.alt ||
              "Expand photograph"
            }
          >
            <MediaImage
              loading="lazy"
              src={asset(photo.src)}
              placeholder={!!photo.sample}
              alt={photo.alt}
              style={{ objectPosition: photo.position || "center" }}
            />
            <span className="tile-expand">
              <Expand size={17} />
            </span>
            {photo.sample && (
              <span className="thumbnail-label">
                <UiText name="samplePhoto" keepAccessible />
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
