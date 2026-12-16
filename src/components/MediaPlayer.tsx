import { FieldText, UiText, useCopy } from "../text/Typography";
import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { asset, downloadAsset } from "../lib";

/** Native playback stays lightweight, and the owning modal controls its lifetime. */
export function MediaPlayer({
  kind,
  src,
  title,
  captions,
  transcript,
  textSource,
}: {
  kind: "audio" | "video";
  src: string;
  title: string;
  captions?: string;
  transcript?: string;
  textSource?: object;
}) {
  const copy = useCopy();
  const player = useRef<HTMLMediaElement | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const media = player.current;
    setFailed(false);
    return () => {
      media?.pause();
    };
  }, [src]);
  const properties = {
    controls: true,
    preload: "none",
    src: asset(src),
    "aria-label": title,
    onError: () => setFailed(true),
    ref: (element: HTMLMediaElement | null) => {
      player.current = element;
    },
  };
  return (
    <div className="media-player">
      {kind === "video" ? (
        <video
          {...properties}
          crossOrigin={
            captions && /^https?:\/\//i.test(asset(captions))
              ? "anonymous"
              : undefined
          }
        >
          {captions && (
            <track
              kind="captions"
              src={asset(captions)}
              srcLang="en"
              label={copy("captionsEnglish") || "English"}
              default
            />
          )}
        </video>
      ) : (
        <audio {...properties} />
      )}
      {transcript && (
        <details className="media-transcript">
          <summary
            aria-label={
              copy("transcriptFor", { title }) || `Read transcript for ${title}`
            }
          >
            <UiText name="mediaTranscript" keepAccessible />
          </summary>
          <div>
            {textSource ? (
              <FieldText object={textSource} field="transcript">
                {transcript}
              </FieldText>
            ) : (
              transcript
            )}
          </div>
        </details>
      )}
      {failed && (
        <div className="media-error" role="status">
          <p>
            <UiText name="mediaFailure" />
          </p>
          <a
            className="text-link"
            href={downloadAsset(src)}
            download
            target="_blank"
            rel="noopener noreferrer"
          >
            <Download size={14} />
            <UiText name="downloadRecording" keepAccessible />
          </a>
        </div>
      )}
    </div>
  );
}
