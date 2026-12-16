import { FieldText, UiText, useCopy, useDerivedText } from "../text/Typography";
import { useEffect, useRef } from "react";
import { ArrowUp, ArrowUpRight, Box, Expand, FileText } from "lucide-react";
import type { ContentBlock, Photo, Project, Resource } from "../types";
import { asset, downloadAsset, readable, visible } from "../lib";
import { MediaImage, EmptyImage } from "./MediaImage";
import { MediaPlayer } from "./MediaPlayer";
import { MetadataSeparator } from "./MetadataSeparator";
import { ProjectAssociation, type AssociationData } from "./ProjectAssociation";

export default function ProjectDetails({
  project,
  samples,
  onDocument,
  onPhotos,
  onExternal,
  associationData,
}: {
  project: Project;
  samples: boolean;
  onDocument: (r: Resource) => void;
  onPhotos: (p: Photo[], i?: number) => void;
  onExternal: (name: string, url: string) => void;
  associationData?: AssociationData;
}) {
  const copy = useCopy();
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    container.current?.closest(".modal__body")?.scrollTo({ top: 0 });
  }, [project.id]);
  return (
    <div className="project-detail" ref={container}>
      <div className="project-overview">
        <div className="project-lead">
          <div className="detail-meta">
            {readable(project.date, samples) && (
              <span>
                <FieldText object={project} field="date" />
              </span>
            )}
            <span>
              <FieldText
                object={project}
                field={
                  readable(project.course || "", samples)
                    ? "course"
                    : "category"
                }
              />
            </span>
          </div>
          <ProjectAssociation
            project={project}
            data={associationData}
            samples={samples}
          />
          <h3>
            <FieldText object={project} field="title" />
          </h3>
          <p>
            <FieldText object={project} field="overview">
              {readable(project.overview, samples)}
            </FieldText>
          </p>
          {samples && (project.sample || project.coverSample) && (
            <div className="illustration-note">
              <UiText name="illustrativeContentProjectDocumentationWillBeAdded" />
            </div>
          )}
          <dl>
            {project.team && (
              <>
                <dt>
                  <UiText name="team" />
                </dt>
                <dd>
                  {readable(project.team, samples) ? (
                    <FieldText object={project} field="team" />
                  ) : (
                    <UiText name="toBeAdded" />
                  )}
                </dd>
              </>
            )}
            {project.contributions && (
              <>
                <dt>
                  <UiText name="myContribution" />
                </dt>
                <dd>
                  {readable(project.contributions, samples) ? (
                    <FieldText object={project} field="contributions" />
                  ) : (
                    <UiText name="toBeAdded" />
                  )}
                </dd>
              </>
            )}
          </dl>
          {project.github && (
            <button
              className="text-link"
              onClick={() =>
                onExternal(copy("githubRepository"), project.github!)
              }
            >
              <UiText name="viewRepository" keepAccessible />{" "}
              <ArrowUpRight size={15} />
            </button>
          )}
        </div>
        {(samples || !project.coverSample) && project.cover ? (
          <MediaImage
            className="project-cover"
            src={asset(project.cover)}
            placeholder={!!project.coverSample}
            alt={copy(
              project.coverSample
                ? "illustrativeProjectCoverAlt"
                : "projectCoverAlt",
              { title: project.title },
            )}
          />
        ) : (
          <div className="pending-media pending-media--project">
            <EmptyImage />
          </div>
        )}
      </div>
      <ProjectContentBlocks
        blocks={project.blocks}
        samples={samples}
        onDocument={onDocument}
        onPhotos={onPhotos}
        onExternal={onExternal}
      />
      <button
        className="text-link project-return"
        onClick={() =>
          container.current?.closest(".modal__body")?.scrollTo({
            top: 0,
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "instant"
              : "smooth",
          })
        }
      >
        <UiText name="returnToTop" keepAccessible /> <ArrowUp size={15} />
      </button>
    </div>
  );
}

export function ProjectContentBlocks({
  blocks,
  samples,
  onDocument,
  onPhotos,
}: {
  blocks: ContentBlock[];
  samples: boolean;
  onDocument: (resource: Resource) => void;
  onPhotos: (photos: Photo[], index?: number) => void;
  onExternal?: (name: string, url: string) => void;
}) {
  const deriveText = useDerivedText();
  return (
    <div className="project-blocks">
      {visible(blocks, samples).map((block, index) => (
        <section
          className={`content-block content-block--${block.type}`}
          key={block.id}
        >
          <div className="block-label">
            <span className="mono">
              <UiText
                name="blockNumber"
                values={{ number: String(index + 1).padStart(2, "0") }}
              />
            </span>
            <h3>
              <FieldText object={block} field="title" />
            </h3>
          </div>
          <div className="block-content">
            {block.text &&
              (block.type === "equation" ? (
                <pre className="equation">
                  <FieldText object={block} field="text" />
                </pre>
              ) : (
                <p>
                  <FieldText object={block} field="text" />
                </p>
              ))}
            {block.type === "list" && block.items && (
              <ul>
                {block.items.map((_, i) => (
                  <li key={i}>
                    <FieldText object={block} field={["items", i]} />
                  </li>
                ))}
              </ul>
            )}
            {block.type === "image" &&
              (block.src ? (
                <button
                  className="block-image"
                  aria-label={!block.title.trim() ? "Expand image" : undefined}
                  onClick={() =>
                    onPhotos([
                      deriveText(
                        {
                          id: block.id,
                          src: block.src!,
                          alt: block.title,
                          caption: block.title,
                          sample: block.sample,
                        },
                        block,
                        { caption: "title", alt: "title" },
                      ),
                    ])
                  }
                >
                  <MediaImage
                    loading="lazy"
                    src={asset(block.src)}
                    placeholder={!!block.sample}
                    alt={block.title}
                  />
                  <Expand size={18} />
                </button>
              ) : (
                <div className="block-image">
                  <EmptyImage />
                </div>
              ))}
            {block.type === "gallery" && block.images && (
              <div className="block-gallery">
                {visible(block.images, samples).map((photo, i) => (
                  <button
                    key={photo.id}
                    aria-label={
                      !photo.alt.trim()
                        ? photo.caption?.trim() || "Expand photograph"
                        : undefined
                    }
                    onClick={() => onPhotos(visible(block.images!, samples), i)}
                  >
                    <MediaImage
                      loading="lazy"
                      src={asset(photo.src)}
                      placeholder={!!photo.sample}
                      alt={photo.alt}
                    />
                    <span>
                      <FieldText
                        object={photo}
                        field="caption"
                        keepAccessible
                      />
                    </span>
                  </button>
                ))}
              </div>
            )}
            {block.type === "document" &&
              block.resource &&
              visible([block.resource], samples).length > 0 && (
                <button
                  className="resource-row"
                  onClick={() => onDocument(block.resource!)}
                >
                  <FileText />
                  <span>
                    <strong>
                      <FieldText
                        object={block.resource}
                        field="title"
                        keepAccessible
                        accessibleFallback="Open document"
                      />
                    </strong>
                    <span className="mono">
                      <FieldText object={block.resource} field="category" />
                      <MetadataSeparator />
                      <FieldText object={block.resource} field="kind">
                        {block.resource.kind.toUpperCase()}
                      </FieldText>
                    </span>
                  </span>
                  <ArrowUpRight />
                </button>
              )}
            {block.type === "video" && block.src && (
              <MediaPlayer
                kind="video"
                src={block.src}
                title={block.title}
                captions={block.captions}
                transcript={block.transcript}
                textSource={block}
              />
            )}
            {block.type === "audio" && block.src && (
              <MediaPlayer
                kind="audio"
                src={block.src}
                title={block.title}
                transcript={block.transcript}
                textSource={block}
              />
            )}
            {block.type === "model" && (
              <div className="model-slot">
                <Box size={44} strokeWidth={1} />
                <span>
                  <UiText name="interactiveModelSpace" />
                </span>
                <p>
                  <UiText name="readyForAFuture3dModelOrEngineering" />
                </p>
                {block.src && (
                  <a
                    className="text-link"
                    href={downloadAsset(block.src)}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <UiText name="downloadModel" keepAccessible />
                    <ArrowUpRight size={15} />
                  </a>
                )}
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
