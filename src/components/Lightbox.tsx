import { useEffect } from "react";
import { FieldText, UiText, useCopy } from "../text/Typography";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Photo } from "../types";
import { asset } from "../lib";
import { Modal } from "./Modal";
import { MediaImage } from "./MediaImage";
import { MetadataSeparator } from "./MetadataSeparator";

export function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: Photo[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const copy = useCopy();
  const photo = photos[index];
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        photos.length < 2 ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !(target instanceof Element) ||
        !target.closest("dialog")?.classList.contains("lightbox") ||
        target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
        )
      )
        return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        onIndex(
          (index + (event.key === "ArrowLeft" ? -1 : 1) + photos.length) %
            photos.length,
        );
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [index, photos.length, onIndex]);
  return (
    <Modal
      accessibleLabel={
        photo.caption?.trim() ||
        photo.alt.trim() ||
        copy("photoTitle") ||
        "Photograph"
      }
      title={
        photo.caption ? (
          <FieldText object={photo} field="caption" keepAccessible />
        ) : (
          <UiText name="photoTitle" keepAccessible />
        )
      }
      size="full"
      className="lightbox"
      onClose={onClose}
    >
      <div className="lightbox-stage">
        <MediaImage
          src={asset(photo.src)}
          alt={photo.alt}
          placeholder={!!photo.sample}
        />
        {photos.length > 1 && (
          <>
            <button
              className="lightbox-arrow lightbox-arrow--left icon-button"
              aria-label={copy("previousPhotograph") || "Previous photograph"}
              onClick={() =>
                onIndex((index - 1 + photos.length) % photos.length)
              }
            >
              <ChevronLeft />
            </button>
            <button
              className="lightbox-arrow lightbox-arrow--right icon-button"
              aria-label={copy("nextPhotograph") || "Next photograph"}
              onClick={() => onIndex((index + 1) % photos.length)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      <div className="lightbox-caption">
        <div>
          <p>
            <FieldText object={photo} field="caption" />
          </p>
          <span className="mono">
            {photo.location && <FieldText object={photo} field="location" />}
            {photo.date && (
              <>
                <MetadataSeparator kind="slash" />
                <FieldText object={photo} field="date" />
              </>
            )}
            {photo.sample && (
              <>
                <MetadataSeparator kind="slash" />
                <UiText name="samplePhotoDetail" />
              </>
            )}
          </span>
        </div>
        <span className="mono">
          <UiText
            name="photoPosition"
            values={{ current: index + 1, total: photos.length }}
          />
        </span>
      </div>
    </Modal>
  );
}
