import { UiText } from "../text/Typography";
import type { Photo, PortfolioData } from "../types";
import { SectionHeading } from "../components/SectionHeading";
import { PhotoGallery } from "../components/PhotoGallery";
import { Feature } from "../components/Feature";
import type { SectionEditingProps } from "./types";
import { SectionNumber } from "./SectionNumber";

interface FunFactsSectionProps extends SectionEditingProps {
  data: Pick<PortfolioData, "afrotc" | "nature" | "veterans" | "piano">;
  showEditing: boolean;
  onPhotos: (photos: Photo[], index?: number) => void;
  onVeterans: () => void;
  onPiano: () => void;
}

export function FunFactsSection({
  data,
  samples,
  editButton,
  number = "05",
  showEditing,
  onPhotos,
  onVeterans,
  onPiano,
}: FunFactsSectionProps) {
  return (
    <section id="fun-facts" className="section">
      <SectionHeading
        number={<SectionNumber name="number05" number={number} />}
        title={<UiText name="funFacts" />}
        description={<UiText name="funFactsNote" />}
        edit={editButton("afrotc")}
      />
      <PhotoGallery
        gallery={data.afrotc}
        samples={samples}
        onOpen={onPhotos}
        edit={editButton("afrotc")}
      />
      <PhotoGallery
        gallery={data.nature}
        samples={samples}
        onOpen={onPhotos}
        edit={editButton("nature")}
      />
      <div className="feature-grid">
        {!data.veterans.hidden && (samples || !data.veterans.sample) && (
          <Feature
            title={data.veterans.title}
            subtitle={data.veterans.category}
            cover={data.veterans.cover}
            showCover={samples || !data.veterans.coverSample}
            sample={!!data.veterans.coverSample}
            onClick={onVeterans}
            textSource={data.veterans}
            doNotExpand={data.veterans.doNotExpand}
          />
        )}
        <Feature
          title="Piano Portfolio"
          subtitle="Selected Performances"
          cover={data.piano.cover}
          showCover={samples || !data.piano.coverSample}
          sample={!!data.piano.coverSample}
          onClick={onPiano}
          titleCopy="pianoTitle"
          subtitleCopy="pianoSubtitle"
        />
      </div>
      {showEditing && (
        <div className="feature-editors">
          {editButton("veterans")}
          {editButton("piano")}
        </div>
      )}
    </section>
  );
}
