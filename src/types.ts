import type { CopyOverrides } from "./text/copy";

export interface TextStyle {
  id: string;
  unresolvedTarget?: string;
  scale?: number;
  hidden?: boolean;
  text?: string;
}

export interface Item {
  id: string;
  hidden?: boolean;
  sample?: boolean;
}
export interface Photo extends Item {
  src: string;
  alt: string;
  caption?: string;
  location?: string;
  date?: string;
  position?: string;
}
export interface Resource extends Item {
  title: string;
  category: string;
  kind: "pdf" | "image" | "video" | "audio";
  src: string;
  original?: string;
  captions?: string;
  transcript?: string;
}
export interface ContentBlock extends Item {
  type:
    | "text"
    | "list"
    | "image"
    | "gallery"
    | "document"
    | "video"
    | "audio"
    | "equation"
    | "model";
  title: string;
  text?: string;
  items?: string[];
  src?: string;
  images?: Photo[];
  resource?: Resource;
  captions?: string;
  transcript?: string;
}
export interface Project extends Item {
  doNotExpand?: boolean;
  title: string;
  year: number;
  category: string;
  date: string;
  course?: string;
  association?: {
    type: "work" | "course" | "manual";
    referenceId?: string;
    text?: string;
  };
  team?: string;
  contributions?: string;
  cover: string;
  coverSample?: boolean;
  overview: string;
  blocks: ContentBlock[];
  github?: string;
}
export interface Work extends Item {
  doNotExpand?: boolean;
  organization: string;
  role: string;
  location: string;
  dates: string;
  logo: string;
  logoSample?: boolean;
  description: string;
  bullets: string[];
  resources: Resource[];
}
export interface Course extends Item {
  doNotExpand?: boolean;
  grade?:
    | ""
    | "A+"
    | "A"
    | "A-"
    | "B+"
    | "B"
    | "B-"
    | "C+"
    | "C"
    | "C-"
    | "D+"
    | "D"
    | "D-"
    | "F"
    | "P"
    | "NP";
  hideGrade?: boolean;
  code: string;
  title: string;
  status: "planned" | "in progress" | "completed";
  categories?: {
    humanities?: boolean;
    coreTechnical?: boolean;
    technicalElective?: boolean;
  };
  description: string;
  instructor?: string;
  resources: Resource[];
}
export interface Semester extends Item {
  label: string;
  level: string;
  courses: Course[];
}
export interface Gallery {
  title: string;
  description: string;
  photos: Photo[];
}
export interface Performance extends Item {
  title: string;
  composer: string;
  date: string;
  description: string;
  audio?: string;
  video?: string;
  captions?: string;
  transcript?: string;
}
export interface CustomEntry extends Item {
  doNotExpand?: boolean;
  title: string;
  thumbnail: string;
  thumbnailSample?: boolean;
  description: string;
  acquiredHow: string;
  images: Photo[];
  resources: Resource[];
  blocks: ContentBlock[];
}
export interface CustomSection extends Item {
  title: string;
  description: string;
  entries: CustomEntry[];
}
export interface PortfolioData {
  schemaVersion: 1;
  sectionOrder?: string[];
  copy?: CopyOverrides;
  textStyles?: TextStyle[];
  textStyleVersion?: 2;
  appearance?: { introIconScale?: number };
  settings: { showPlaceholders: boolean };
  profile: {
    name: string;
    discipline: string;
    university: string;
    graduation: string;
    introduction: string;
    location: string;
    photo: Photo;
    resume: Resource;
    resumePreview: string;
    universityLogo: string;
    universityLogoSample?: boolean;
    linkedin: string;
    github: string;
    linkedinLogo?: string;
    githubLogo?: string;
    linksSample?: boolean;
  };
  certifications: (Item & {
    name: string;
    organization: string;
    date: string;
    resource?: Resource;
    url?: string;
  })[];
  work: Work[];
  projects: Project[];
  semesters: Semester[];
  customSections?: CustomSection[];
  afrotc: Gallery;
  nature: Gallery;
  veterans: Project;
  piano: {
    cover: string;
    coverSample?: boolean;
    description: string;
    performances: Performance[];
  };
  contact: {
    email: string;
    phone: string;
    linkedin: string;
    youtube: string;
    sample: boolean;
  };
}
