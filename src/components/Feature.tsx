import { FieldText, UiText, useCopy } from "../text/Typography";
import type { CopyKey } from "../text/copy";
import { Expand } from "lucide-react";
import { asset } from "../lib";
import { MediaImage } from "./MediaImage";

export function Feature({
  title,
  subtitle,
  cover,
  showCover,
  sample,
  onClick,
  textSource,
  titleField = "title",
  subtitleField = "category",
  titleCopy,
  subtitleCopy,
  doNotExpand = false,
}: {
  title: string;
  subtitle: string;
  cover: string;
  showCover: boolean;
  sample: boolean;
  onClick: () => void;
  textSource?: object;
  titleField?: string;
  subtitleField?: string;
  titleCopy?: CopyKey;
  subtitleCopy?: CopyKey;
  doNotExpand?: boolean;
}) {
  const copy = useCopy();
  const Tile = doNotExpand ? "article" : "button";
  return (
    <Tile
      className={`feature-tile${doNotExpand ? " is-static" : ""}`}
      onClick={doNotExpand ? undefined : onClick}
    >
      {
        <MediaImage
          loading="lazy"
          src={showCover && cover ? asset(cover) : ""}
          placeholder={sample}
          alt={copy(sample ? "sampleFeatureCoverAlt" : "featureCoverAlt", {
            title,
          })}
        />
      }
      {showCover && sample && (
        <span className="feature-sample mono">
          <UiText name="sampleCover" keepAccessible />
        </span>
      )}
      <span className="feature-caption">
        <span className="mono">
          {subtitleCopy ? (
            <UiText name={subtitleCopy} />
          ) : textSource ? (
            <FieldText object={textSource} field={subtitleField}>
              {subtitle}
            </FieldText>
          ) : (
            subtitle
          )}
        </span>
        <strong>
          {titleCopy ? (
            <UiText name={titleCopy} keepAccessible />
          ) : textSource ? (
            <FieldText
              object={textSource}
              field={titleField}
              keepAccessible={!doNotExpand}
              accessibleFallback="Open details"
            >
              {title}
            </FieldText>
          ) : (
            title
          )}
        </strong>
      </span>
      {!doNotExpand && (
        <span className="feature-expand">
          <Expand size={18} />
        </span>
      )}
    </Tile>
  );
}
