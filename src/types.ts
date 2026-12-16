export interface Item { id: string; hidden?: boolean; sample?: boolean }
export interface Photo extends Item { src: string; alt: string; caption?: string; location?: string; date?: string; position?: string }
export interface Resource extends Item { title: string; category: string; kind: 'pdf' | 'image' | 'video' | 'audio'; src: string; original?: string }
export interface ContentBlock extends Item { type: 'text' | 'list' | 'image' | 'gallery' | 'document' | 'video' | 'audio' | 'equation' | 'model'; title: string; text?: string; items?: string[]; src?: string; images?: Photo[]; resource?: Resource }
export interface Project extends Item { title: string; year: number; category: string; date: string; course?: string; team?: string; contributions?: string; cover: string; overview: string; blocks: ContentBlock[]; github?: string }
export interface Work extends Item { organization: string; role: string; location: string; dates: string; logo: string; description: string; bullets: string[]; resources: Resource[] }
export interface Course extends Item { code: string; title: string; status: 'planned' | 'in progress' | 'completed'; description: string; instructor?: string; resources: Resource[] }
export interface Semester extends Item { label: string; level: string; courses: Course[] }
export interface Gallery { title: string; description: string; photos: Photo[] }
export interface Performance extends Item { title: string; composer: string; date: string; description: string; audio?: string; video?: string }
export interface PortfolioData {
  schemaVersion: 1;
  settings: { showPlaceholders: boolean };
  profile: { name: string; discipline: string; university: string; graduation: string; introduction: string; location: string; photo: Photo; resume: Resource; resumePreview: string; universityLogo: string; linkedin: string; github: string };
  certifications: (Item & { name: string; organization: string; date: string; resource?: Resource; url?: string })[];
  work: Work[];
  projects: Project[];
  semesters: Semester[];
  afrotc: Gallery;
  nature: Gallery;
  veterans: Project;
  piano: { cover: string; description: string; performances: Performance[] };
  contact: { email: string; phone: string; linkedin: string; youtube: string; sample: boolean };
}
