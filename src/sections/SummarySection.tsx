import { UiText, FieldText } from "../text/Typography";
import type { CSSProperties } from "react";
import { ArrowUpRight, Expand, MapPin } from "lucide-react";
import type { Photo, PortfolioData, Resource } from "../types";
import { asset, visible } from "../lib";
import { BrandIcon } from "../components/BrandIcon";
import { EmptyImage, MediaImage } from "../components/MediaImage";
import { ResumePreview } from "../components/ResumePreview";
import { resolveResume } from "../resume";
import type { SectionEditingProps } from "./types";
import { SectionNumber } from "./SectionNumber";

interface SummarySectionProps extends SectionEditingProps {
  data: Pick<PortfolioData, "profile" | "certifications" | "appearance">;
  onDocument: (resource: Resource) => void;
  onPhotos: (photos: Photo[], index?: number) => void;
  onExternal: (name: string, url: string) => void;
}

export function SummarySection({
  data,
  samples,
  editButton,
  number = "01",
  onDocument,
  onPhotos,
  onExternal,
}: SummarySectionProps) {
  const showPhoto =
    !data.profile.photo.hidden && (samples || !data.profile.photo.sample);
  const { resource: resumeDocument, previewSrc } = resolveResume(data.profile);
  const showResume =
    !resumeDocument.hidden && (samples || !resumeDocument.sample);
  const showSocials = samples || !data.profile.linksSample;
  return (
    <section id="summary" className="summary section">
      <div className="section-kicker">
        <span className="section-number">
          <SectionNumber name="summaryNumber" number={number} />
        </span>
        <span>
          <UiText name="summary2" />
        </span>
        {editButton("profile")}
      </div>
      <div className="intro-grid">
        <div className="introduction">
          <div className="intro-title">
            <h1>
              <FieldText object={data.profile} field="name" />
              <span className="name-suffix">
                <UiText name="nameSuffix" />
              </span>
            </h1>
            <p className="discipline">
              <FieldText object={data.profile} field="discipline" />
            </p>
          </div>
          <div className="education">
            <p>
              <FieldText object={data.profile} field="university" />
            </p>
            <p className="mono">
              <UiText name="expectedGraduation" />{" "}
              <FieldText object={data.profile} field="graduation" />
            </p>
          </div>
          <p className="intro-description">
            <FieldText object={data.profile} field="introduction" />
          </p>
          <div
            className="intro-links"
            style={
              {
                "--intro-icon-scale": data.appearance?.introIconScale ?? 1.7,
              } as CSSProperties
            }
          >
            {(samples || !data.profile.universityLogoSample) &&
              data.profile.universityLogo && (
                <MediaImage
                  className="cal-logo"
                  placeholder={!!data.profile.universityLogoSample}
                  src={asset(data.profile.universityLogo)}
                  alt={`${data.profile.university}${data.profile.universityLogoSample ? " — placeholder wordmark" : ""}`}
                />
              )}
            {showSocials && (data.profile.linkedin || data.profile.github) && (
              <span className="intro-links-divider" />
            )}
            {showSocials && data.profile.linkedin && (
              <button
                className="social-link"
                aria-label="View LinkedIn link"
                onClick={() => onExternal("LinkedIn", data.profile.linkedin)}
              >
                {data.profile.linkedinLogo ? (
                  <img alt="" src={asset(data.profile.linkedinLogo)} />
                ) : (
                  <BrandIcon brand="linkedin" />
                )}
              </button>
            )}
            {showSocials && data.profile.github && (
              <button
                className="social-link"
                aria-label="View GitHub link"
                onClick={() => onExternal("GitHub", data.profile.github)}
              >
                {data.profile.githubLogo ? (
                  <img alt="" src={asset(data.profile.githubLogo)} />
                ) : (
                  <BrandIcon brand="github" />
                )}
              </button>
            )}
            <span className="location">
              <MapPin size={12} />
              <FieldText object={data.profile} field="location" />
            </span>
          </div>
        </div>
        <div className="intro-media">
          {showResume ? (
            <button
              className="resume-preview"
              onClick={() => onDocument(resumeDocument)}
              aria-label="Open resume"
              data-resume-source={resumeDocument.src}
            >
              <ResumePreview
                src={previewSrc}
                title={`resume for ${data.profile.name}`}
                sample={resumeDocument.sample}
              />
              <span className="media-expand">
                <Expand size={16} />
              </span>
            </button>
          ) : (
            <div className="unavailable-preview">
              <EmptyImage />
            </div>
          )}
          <div className="media-caption">
            <span>
              <UiText name="rSum" />
            </span>
            <span className="mono">
              <UiText
                name={
                  showResume && resumeDocument.sample
                    ? "resumeSampleFormat"
                    : "resumeFormat"
                }
              />
              <ArrowUpRight size={13} />
            </span>
          </div>
        </div>
        <div className="intro-media">
          {showPhoto ? (
            <button
              className="portrait-preview"
              onClick={() => onPhotos([data.profile.photo])}
              aria-label={`Expand profile ${data.profile.photo.sample ? "placeholder " : ""}photograph`}
            >
              <MediaImage
                placeholder={!!data.profile.photo.sample}
                src={asset(data.profile.photo.src)}
                alt={data.profile.photo.alt}
                style={{
                  objectPosition: data.profile.photo.position || "center",
                }}
                fetchPriority="high"
              />
              {data.profile.photo.sample && (
                <span className="photo-sample">
                  <UiText name="placeholderPhotograph" keepAccessible />
                </span>
              )}
              <span className="media-expand">
                <Expand size={16} />
              </span>
            </button>
          ) : (
            <div className="unavailable-preview">
              <EmptyImage />
            </div>
          )}
          <div className="media-caption">
            <span>
              {showPhoto ? (
                data.profile.photo.location ? (
                  <FieldText object={data.profile.photo} field="location" />
                ) : (
                  <UiText name="photoFallbackCaption" />
                )
              ) : (
                <UiText name="unavailablePhotoCaption" />
              )}
            </span>
            <span className="mono">
              {showPhoto && data.profile.photo.sample && (
                <UiText name="sample" />
              )}
              <ArrowUpRight size={13} />
            </span>
          </div>
        </div>
      </div>
      <div className="awards-row">
        <div>
          <h3>
            <UiText name="certificationsAwards" />
          </h3>
          {editButton("certifications")}
        </div>
        <ul>
          {visible(data.certifications, samples).map((award) => (
            <li key={award.id}>
              <span>
                <FieldText object={award} field="name" />
                {award.sample && (
                  <span className="sample-label">
                    <UiText name="sample" />
                  </span>
                )}
              </span>
              <span className="award-meta">
                <FieldText object={award} field="organization" />{" "}
                <span className="mono award-date">
                  <span className="award-date-separator">
                    <UiText name="metadataSlash" />{" "}
                  </span>
                  <FieldText object={award} field="date" />
                </span>
                {award.resource &&
                  visible([award.resource], samples).length > 0 && (
                    <button
                      className="icon-button"
                      aria-label={`View ${award.name} document`}
                      onClick={() => onDocument(award.resource!)}
                    >
                      <ArrowUpRight size={13} />
                    </button>
                  )}
                {award.url && (
                  <button
                    className="icon-button"
                    aria-label={`Open ${award.name} link`}
                    onClick={() => onExternal(award.name, award.url!)}
                  >
                    <ArrowUpRight size={13} />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {!visible(data.certifications, samples).length && (
          <p className="muted">
            <UiText name="detailsToBeAdded" />
          </p>
        )}
      </div>
    </section>
  );
}
