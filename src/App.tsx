import { UiText } from "./text/Typography";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Code2,
  LockKeyhole,
  Menu,
  Pencil,
  X,
} from "lucide-react";
import initialData from "./content/portfolio.json";
import type { Photo, PortfolioData, Resource } from "./types";
import { readable, visible } from "./lib";
import { Modal } from "./components/Modal";
import { Lightbox } from "./components/Lightbox";
import { ResourceList } from "./components/ResourceList";
import { MediaPlayer } from "./components/MediaPlayer";
import { MetadataSeparator } from "./components/MetadataSeparator";
import { AdministratorFields } from "./components/AdministratorFields";
import { DocumentViewerFrame } from "./components/DocumentViewerFrame";
import { AsyncPanel } from "./components/AsyncPanel";
import { HostedPortfolioData } from "./components/HostedPortfolioData";
import { SummarySection } from "./sections/SummarySection";
import { WorkHistorySection } from "./sections/WorkHistorySection";
import { ProjectsSection } from "./sections/ProjectsSection";
import {
  CourseworkSection,
  CourseCategoryLabels,
  CourseGradeLabel,
} from "./sections/CourseworkSection";
import { FunFactsSection } from "./sections/FunFactsSection";
import { ContactSection } from "./sections/ContactSection";
import { usePortfolioData } from "./hooks/usePortfolioData";
import { useNavigationFit } from "./hooks/useNavigationFit";
import { TypographyProvider, FieldText } from "./text/Typography";
import { resolveSectionOrder, sectionCopyKeys } from "./content/section-order";
import {
  withDefaultCustomSections,
  customSectionAnchor,
} from "./content/custom-sections";
import { CustomSectionsSection } from "./sections/CustomSectionsSection";
import { HOSTED_EDITOR } from "./editor/hosted-config";
import { authRequest, type HostedSession } from "./editor/hosted-auth";
import {
  OWNER_EDITOR_URL,
  PAGES_PUBLIC,
  LOCAL_SHARED_VIEW,
  PUBLIC_SITE_URL,
  LOCAL_PREVIEW_URL,
} from "./public-config";
import { sourceIndex } from "./content/sourceIndex";
import {
  selectDocument,
  resolveDocument,
  selectGallery,
  resolveGallery,
  type GallerySelection,
} from "./content/mediaSelection";

const loadProjectDetails = () => import("./components/ProjectDetails");
const loadCustomEntryDetails = () => import("./components/CustomEntryDetails");
const loadHostedLogin = HOSTED_EDITOR
  ? () => import("./editor/HostedLogin")
  : null;
const loadOwnerSecurity = HOSTED_EDITOR
  ? () => import("./editor/OwnerSecurity")
  : null;
const loadEditor = HOSTED_EDITOR
  ? () => import("./editor/HostedEditor")
  : import.meta.env.DEV
    ? () => import("./editor/Editor")
    : null;
type Detail =
  | { type: "project"; id: string }
  | { type: "course"; courseId: string; semesterId: string }
  | { type: "work"; workId: string }
  | { type: "veterans" }
  | { type: "piano" }
  | { type: "custom"; sectionId: string; entryId: string }
  | { type: "security" }
  | { type: "admin" };

export default function App() {
  return HOSTED_EDITOR || PAGES_PUBLIC ? (
    <HostedPortfolioData>
      {(source, preserveDraft) => (
        <PortfolioApp source={source} onDraftChange={preserveDraft} />
      )}
    </HostedPortfolioData>
  ) : (
    <PortfolioApp source={initialData as PortfolioData} />
  );
}

function PortfolioApp({
  source,
  onDraftChange,
}: {
  source: PortfolioData;
  onDraftChange?: (data: PortfolioData) => void;
}) {
  const sourceData = useMemo(() => withDefaultCustomSections(source), [source]);
  const {
    data,
    savedData,
    setData: changeData,
    acceptSaved,
    conflict,
  } = usePortfolioData(sourceData);
  const setData = useCallback(
    (next: PortfolioData) => {
      // Capture the attempted edit before a later rendering failure can unmount it.
      onDraftChange?.(next);
      changeData(next);
    },
    [changeData, onDraftChange],
  );
  const [active, setActive] = useState("summary");
  const navigationTarget = useRef<string | null>(null);
  const initialNavigation = useRef(true);
  const [menu, setMenu] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [document, setDocument] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<GallerySelection | null>(null);
  const [external, setExternal] = useState<{
    name: string;
    url: string;
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorSection, setEditorSection] = useState("profile");
  const [previewing, setPreviewing] = useState(false);
  const [ownerSession, setOwnerSession] = useState<HostedSession>({
    authenticated: false,
    hasPasskeys: false,
  });
  const ownerSessionRef = useRef(ownerSession);
  const autoEditStarted = useRef(false);
  ownerSessionRef.current = ownerSession;
  const samples = data.settings.showPlaceholders;
  const customSections = useMemo(
    () => visible(data.customSections ?? [], samples),
    [data.customSections, samples],
  );
  const sections = useMemo(
    () =>
      resolveSectionOrder(data).filter(
        (id) =>
          Object.hasOwn(sectionCopyKeys, id) ||
          customSections.some((section) => customSectionAnchor(section) === id),
      ),
    [data.sectionOrder, data.customSections, customSections],
  );
  const firstSection = sections[0];
  const navigationContent = useMemo(
    () => ({
      sections,
      copy: data.copy,
      textStyles: data.textStyles,
      name: data.profile.name,
    }),
    [sections, data.copy, data.textStyles, data.profile.name],
  );
  const { headerRef, compact: compactNavigation } =
    useNavigationFit(navigationContent);
  const currentCustomSection =
    detail?.type === "custom"
      ? customSections.find((section) => section.id === detail.sectionId)
      : undefined;
  const currentCustomEntry =
    detail?.type === "custom" && currentCustomSection
      ? visible(currentCustomSection.entries, samples).find(
          (entry) => entry.id === detail.entryId && !entry.doNotExpand,
        )
      : undefined;
  const contentIndex = useMemo(() => sourceIndex(data), [data]);
  const activeDocument = resolveDocument(data, contentIndex, document, samples);
  const activeGallery = resolveGallery(contentIndex, lightbox, samples);
  useEffect(() => {
    if (document && !activeDocument) setDocument(null);
    if (lightbox && !activeGallery) setLightbox(null);
    else if (
      lightbox &&
      activeGallery &&
      (lightbox.selected !== activeGallery.selection.selected ||
        lightbox.index !== activeGallery.index)
    )
      setLightbox(activeGallery.selection);
  }, [document, activeDocument, lightbox, activeGallery]);
  // Match modal navigation to the visible, year-grouped grid. Sort is stable,
  // so the editor's ordering within a year is preserved.
  const projects = visible(data.projects, samples).sort(
    (a, b) => b.year - a.year,
  );
  const expandableProjects = projects.filter((project) => !project.doNotExpand);
  const currentSemester =
    detail?.type === "course"
      ? visible(data.semesters, samples).find(
          (semester) => semester.id === detail.semesterId,
        )
      : undefined;
  const currentCourse =
    detail?.type === "course" && currentSemester
      ? visible(currentSemester.courses, samples).find(
          (course) => course.id === detail.courseId && !course.doNotExpand,
        )
      : undefined;
  const currentWork =
    detail?.type === "work"
      ? visible(data.work, samples).find(
          (work) => work.id === detail.workId && !work.doNotExpand,
        )
      : undefined;
  const currentProject =
    detail?.type === "project"
      ? expandableProjects.find((project) => project.id === detail.id)
      : undefined;
  const showVeterans =
    !data.veterans.hidden &&
    !data.veterans.doNotExpand &&
    (samples || !data.veterans.sample);
  useEffect(() => {
    const removed =
      (detail?.type === "veterans" && !showVeterans) ||
      (detail?.type === "course" && !currentCourse) ||
      (detail?.type === "work" && !currentWork) ||
      (detail?.type === "project" && !currentProject) ||
      (detail?.type === "custom" && !currentCustomEntry);
    if (removed) setDetail(null);
  }, [
    detail?.type,
    showVeterans,
    currentCourse,
    currentWork,
    currentProject,
    currentCustomEntry,
  ]);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      // A short section near the bottom cannot reach the usual activation line.
      // Keep an explicitly chosen destination active until the user scrolls.
      if (
        navigationTarget.current &&
        sections.includes(navigationTarget.current)
      ) {
        setActive(navigationTarget.current);
        return;
      }
      const line = window.innerHeight * 0.28;
      let current = firstSection;
      for (const id of sections) {
        const top =
          window.document.getElementById(id)?.getBoundingClientRect().top ??
          Infinity;
        if (top > line) break;
        current = id;
      }
      if (
        window.innerHeight + window.scrollY >=
        window.document.documentElement.scrollHeight - 8
      )
        current = sections[sections.length - 1];
      setActive(current);
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const scrollIntent = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("dialog"))
        return;
      if (
        event instanceof KeyboardEvent &&
        ![
          "ArrowUp",
          "ArrowDown",
          "PageUp",
          "PageDown",
          "Home",
          "End",
          " ",
        ].includes(event.key)
      )
        return;
      navigationTarget.current = null;
      scroll();
    };
    const hashChanged = () => {
      const target = window.location.hash.slice(1);
      navigationTarget.current = sections.includes(target) ? target : null;
      scroll();
    };
    const scrollbarIntent = (event: PointerEvent) => {
      if (event.clientX >= window.document.documentElement.clientWidth)
        scrollIntent(event);
    };
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("wheel", scrollIntent, { passive: true });
    window.addEventListener("touchstart", scrollIntent, { passive: true });
    window.addEventListener("keydown", scrollIntent);
    window.addEventListener("hashchange", hashChanged);
    window.addEventListener("pointerdown", scrollbarIntent, { passive: true });
    if (initialNavigation.current) {
      initialNavigation.current = false;
      const target = window.location.hash.slice(1);
      if (sections.includes(target)) {
        navigationTarget.current = target;
        window.document
          .getElementById(target)
          ?.scrollIntoView({ behavior: "instant" });
      }
    }
    update();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("wheel", scrollIntent);
      window.removeEventListener("touchstart", scrollIntent);
      window.removeEventListener("keydown", scrollIntent);
      window.removeEventListener("hashchange", hashChanged);
      window.removeEventListener("pointerdown", scrollbarIntent);
    };
  }, [sections]);

  useEffect(() => {
    if (!menu) return;
    const closeMenu = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(false);
        window.document
          .querySelector<HTMLButtonElement>(".mobile-toggle")
          ?.focus();
      }
    };
    const clickOutside = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest(".site-header"))
        setMenu(false);
    };
    window.addEventListener("keydown", closeMenu);
    window.addEventListener("pointerdown", clickOutside);
    return () => {
      window.removeEventListener("keydown", closeMenu);
      window.removeEventListener("pointerdown", clickOutside);
    };
  }, [menu]);

  const edit = (section: string) => {
    if (HOSTED_EDITOR && !ownerSession.authenticated) {
      setDetail({ type: "admin" });
      return;
    }
    setEditorSection(section);
    setEditing(true);
    setPreviewing(false);
    setEditorOpen(true);
  };
  const enterDeveloperMode = async () => {
    if (!HOSTED_EDITOR) {
      if (PAGES_PUBLIC) {
        window.location.assign(OWNER_EDITOR_URL);
        return;
      }
      if (import.meta.env.DEV) edit("profile");
      else setDetail({ type: "admin" });
      return;
    }
    try {
      const session = await authRequest<HostedSession>("session");
      setOwnerSession(session);
      if (session.authenticated) {
        setEditorSection("profile");
        setEditing(true);
        setPreviewing(false);
        setEditorOpen(true);
      } else setDetail({ type: "admin" });
    } catch {
      setDetail({ type: "admin" });
    }
  };
  useEffect(() => {
    if (
      HOSTED_EDITOR &&
      !autoEditStarted.current &&
      new URLSearchParams(window.location.search).get("edit") === "1"
    ) {
      autoEditStarted.current = true;
      void enterDeveloperMode();
    }
  }, []);
  const editButton = (section: string) =>
    editing && !previewing ? (
      <button className="edit-button" onClick={() => edit(section)}>
        <Pencil size={13} /> <UiText name="edit" keepAccessible />
      </button>
    ) : null;
  const openExternal = (name: string, url: string) => {
    if (url) setExternal({ name, url });
  };
  const openPhotos = (photos: Photo[], index = 0) =>
    setLightbox(selectGallery(contentIndex, photos, index));
  const openDocument = (resource: Resource) =>
    setDocument(selectDocument(contentIndex, resource));
  const projectIndex = expandableProjects.findIndex(
    (p) => p.id === currentProject?.id,
  );
  const jumpProject = (delta: number) =>
    setDetail({
      type: "project",
      id: expandableProjects[
        (projectIndex + delta + expandableProjects.length) %
          expandableProjects.length
      ].id,
    });

  return (
    <TypographyProvider
      data={data}
      editing={editing && !previewing}
      onChange={setData}
    >
      <a className="skip-link" href={`#${firstSection}`}>
        <UiText name="skipToMainContent" keepAccessible />
      </a>
      <header
        ref={headerRef}
        className={`site-header${compactNavigation ? " is-compact" : ""}`}
      >
        <div className="header-inner">
          <a
            href="#summary"
            className="wordmark"
            onClick={() => {
              navigationTarget.current = "summary";
              setActive("summary");
              setMenu(false);
            }}
          >
            <UiText name="headerName" keepAccessible />
            <span className="wordmark-dot">
              <UiText name="nameSuffix" />
            </span>
          </a>
          <button
            className="icon-button mobile-toggle"
            aria-expanded={menu}
            aria-controls="primary-navigation"
            aria-label={menu ? "Close navigation" : "Open navigation"}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
          <nav
            id="primary-navigation"
            aria-label="Main navigation"
            className={menu ? "navigation is-open" : "navigation"}
          >
            {sections.map((id) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={active === id ? "location" : undefined}
                onClick={() => {
                  navigationTarget.current = id;
                  setActive(id);
                  setMenu(false);
                }}
              >
                {sectionCopyKeys[id] ? (
                  <UiText name={sectionCopyKeys[id]} keepAccessible />
                ) : (
                  <FieldText
                    object={customSections.find(
                      (section) => customSectionAnchor(section) === id,
                    )!}
                    field="title"
                    keepAccessible
                    accessibleFallback={`Custom section ${customSections.findIndex((section) => customSectionAnchor(section) === id) + 1}`}
                  />
                )}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="container">
        <div className="utility-row">
          {editing && (
            <span className="editing-indicator">
              <span />
              <UiText
                name={
                  previewing ? "previewingPublicView" : "localEditingActive"
                }
              />
            </span>
          )}
          {LOCAL_SHARED_VIEW && PUBLIC_SITE_URL && (
            <a
              className="developer-button"
              href={PUBLIC_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ArrowUpRight size={14} />
              <UiText name="viewPublishedSite" keepAccessible />
            </a>
          )}
          <button
            className="developer-button"
            onClick={() => void enterDeveloperMode()}
          >
            <Code2 size={14} />
            <UiText
              name={previewing ? "returnToEditing" : "developerMode"}
              keepAccessible
            />
          </button>
          {HOSTED_EDITOR && ownerSession.authenticated && (
            <button
              className="developer-button"
              onClick={() => setDetail({ type: "security" })}
            >
              <LockKeyhole size={14} />
              <UiText name="accountSecurity" keepAccessible />
            </button>
          )}
          {HOSTED_EDITOR && ownerSession.authenticated && editing && (
            <>
              {PUBLIC_SITE_URL && (
                <a
                  className="developer-button"
                  href={PUBLIC_SITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <UiText name="publicWebsite" keepAccessible />{" "}
                  <ArrowUpRight size={14} />
                </a>
              )}
              {LOCAL_PREVIEW_URL && (
                <a
                  className="developer-button"
                  href={LOCAL_PREVIEW_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <UiText name="localPreview" keepAccessible />{" "}
                  <ArrowUpRight size={14} />
                </a>
              )}
            </>
          )}
        </div>
        {conflict && (
          <div className="content-sync-notice" role="status">
            <p>
              <UiText name="portfolioFilesChangedWhileYouHadUnsavedEdits" />
            </p>
            <button className="text-link" onClick={() => edit(editorSection)}>
              <UiText name="reviewDraft" keepAccessible /> <Pencil size={13} />
            </button>
          </div>
        )}
        {sections.map((id, index) => {
          const presentation = {
            samples,
            editButton,
            number: String(index + 1).padStart(2, "0"),
          };
          switch (id) {
            case "summary":
              return (
                <SummarySection
                  key={id}
                  {...presentation}
                  data={data}
                  onDocument={openDocument}
                  onPhotos={openPhotos}
                  onExternal={openExternal}
                />
              );
            case "work-history":
              return (
                <WorkHistorySection
                  key={id}
                  {...presentation}
                  data={data}
                  onWork={(work) =>
                    setDetail({ type: "work", workId: work.id })
                  }
                />
              );
            case "university-projects":
              return (
                <ProjectsSection
                  key={id}
                  {...presentation}
                  projects={projects}
                  associationData={data}
                  onProject={(projectId) =>
                    setDetail({ type: "project", id: projectId })
                  }
                />
              );
            case "coursework":
              return (
                <CourseworkSection
                  key={id}
                  {...presentation}
                  data={data}
                  onCourse={(course, semester) =>
                    setDetail({
                      type: "course",
                      courseId: course.id,
                      semesterId: semester.id,
                    })
                  }
                />
              );
            case "fun-facts":
              return (
                <FunFactsSection
                  key={id}
                  {...presentation}
                  data={data}
                  showEditing={editing && !previewing}
                  onPhotos={openPhotos}
                  onVeterans={() => setDetail({ type: "veterans" })}
                  onPiano={() => setDetail({ type: "piano" })}
                />
              );
            case "contact":
              return (
                <ContactSection
                  key={id}
                  {...presentation}
                  data={data}
                  onExternal={openExternal}
                />
              );
            default:
              return (
                <CustomSectionsSection
                  key={id}
                  {...presentation}
                  sections={[
                    customSections.find(
                      (section) => customSectionAnchor(section) === id,
                    )!,
                  ]}
                  startNumber={index + 1}
                  onEntry={(section, entry) =>
                    setDetail({
                      type: "custom",
                      sectionId: section.id,
                      entryId: entry.id,
                    })
                  }
                />
              );
          }
        })}
        <footer className="site-footer">
          <span>
            <UiText
              name="footerCopyright"
              values={{ year: new Date().getFullYear() }}
            />
          </span>
          <span className="footer-center mono">
            <UiText name="footerNote" />
          </span>
          <a
            href={`#${firstSection}`}
            className="back-top"
            onClick={() => {
              navigationTarget.current = firstSection;
              setActive(firstSection);
            }}
          >
            <UiText name="backToTop" keepAccessible /> <ArrowUp size={15} />
          </a>
        </footer>
      </main>

      {currentProject && (
        <Modal
          title={<FieldText object={currentProject} field="title" />}
          accessibleLabel={currentProject.title.trim() || "Project details"}
          onClose={() => setDetail(null)}
          tools={
            <div className="project-nav">
              <span className="mono">
                <UiText
                  name="projectPosition"
                  values={{
                    current: projectIndex + 1,
                    total: expandableProjects.length,
                  }}
                />
              </span>
              <button
                className="icon-button"
                aria-label="Previous project"
                onClick={() => jumpProject(-1)}
              >
                <ChevronLeft size={20} />
              </button>
              <button
                className="icon-button"
                aria-label="Next project"
                onClick={() => jumpProject(1)}
              >
                <ChevronRight size={20} />
              </button>
            </div>
          }
        >
          <AsyncPanel
            load={loadProjectDetails}
            resetKey={currentProject.id}
            loading={
              <div className="empty-state" role="status">
                <UiText name="loadingProject" />
              </div>
            }
            componentProps={{
              project: currentProject,
              associationData: data,
              samples,
              onDocument: openDocument,
              onPhotos: openPhotos,
              onExternal: openExternal,
            }}
          />
        </Modal>
      )}
      {detail?.type === "veterans" && showVeterans && (
        <Modal
          title={<FieldText object={data.veterans} field="title" />}
          accessibleLabel={data.veterans.title.trim() || "Experience details"}
          onClose={() => setDetail(null)}
        >
          <AsyncPanel
            load={loadProjectDetails}
            resetKey={data.veterans.id}
            loading={
              <div className="empty-state" role="status">
                <UiText name="loadingProject" />
              </div>
            }
            componentProps={{
              project: data.veterans,
              associationData: data,
              samples,
              onDocument: openDocument,
              onPhotos: openPhotos,
              onExternal: openExternal,
            }}
          />
        </Modal>
      )}
      {currentCustomEntry && (
        <Modal
          title={<FieldText object={currentCustomEntry} field="title" />}
          accessibleLabel={currentCustomEntry.title.trim() || "Entry details"}
          onClose={() => setDetail(null)}
        >
          <AsyncPanel
            load={loadCustomEntryDetails}
            resetKey={currentCustomEntry.id}
            loading={
              <div className="empty-state">
                <UiText name="loadingProject" />
              </div>
            }
            componentProps={{
              entry: currentCustomEntry,
              samples,
              onDocument: openDocument,
              onPhotos: openPhotos,
              onExternal: openExternal,
            }}
          />
        </Modal>
      )}
      {currentCourse && currentSemester && (
        <Modal
          accessibleLabel={
            [currentCourse.code, currentCourse.title]
              .filter((value) => value.trim())
              .join(" — ") || "Course details"
          }
          title={
            <>
              <FieldText object={currentCourse} field="code" />
              <MetadataSeparator />
              <FieldText object={currentCourse} field="title" />
            </>
          }
          size="medium"
          onClose={() => setDetail(null)}
        >
          <div className="course-detail">
            <div className="detail-meta">
              <span>
                <FieldText object={currentSemester} field="label" />
              </span>
              <span>
                <FieldText object={currentCourse} field="status">
                  <UiText
                    name={
                      currentCourse.status === "completed"
                        ? "courseCompleted"
                        : currentCourse.status === "planned"
                          ? "coursePlanned"
                          : "courseInProgress"
                    }
                  />
                </FieldText>
              </span>
              {currentCourse.sample && (
                <span className="sample-label">
                  <UiText name="sampleCourse2" />
                </span>
              )}
            </div>
            <div className="course-classification">
              <CourseCategoryLabels categories={currentCourse.categories} />
              <CourseGradeLabel
                grade={currentCourse.grade}
                hideGrade={currentCourse.hideGrade}
                course={currentCourse}
              />
            </div>
            <p>
              <FieldText object={currentCourse} field="description">
                {readable(currentCourse.description, samples)}
              </FieldText>
            </p>
            {readable(currentCourse.instructor || "", samples) && (
              <p className="muted">
                <UiText name="instructor" />{" "}
                <FieldText object={currentCourse} field="instructor" />
              </p>
            )}
            <h3>
              <UiText name="documentsResources" />
            </h3>
            <ResourceList
              resources={visible(currentCourse.resources, samples)}
              onOpen={openDocument}
            />
          </div>
        </Modal>
      )}
      {currentWork && (
        <Modal
          title={<FieldText object={currentWork} field="organization" />}
          accessibleLabel={currentWork.organization.trim() || "Work details"}
          size="medium"
          onClose={() => setDetail(null)}
        >
          <div className="course-detail">
            <p>
              <FieldText object={currentWork} field="role" />
            </p>
            <div className="detail-meta">
              <span>
                <FieldText object={currentWork} field="location" />
              </span>
              <span>
                <FieldText object={currentWork} field="dates" />
              </span>
            </div>
            {readable(currentWork.description, samples) && (
              <p>
                <FieldText object={currentWork} field="description">
                  {readable(currentWork.description, samples)}
                </FieldText>
              </p>
            )}
            <ul>
              {currentWork.bullets.map(
                (bullet, index) =>
                  readable(bullet, samples) && (
                    <li key={index}>
                      <FieldText
                        object={currentWork}
                        field={["bullets", index]}
                      >
                        {bullet}
                      </FieldText>
                    </li>
                  ),
              )}
            </ul>
            <ResourceList
              resources={visible(currentWork.resources, samples)}
              onOpen={openDocument}
            />
          </div>
        </Modal>
      )}
      {detail?.type === "piano" && (
        <Modal
          title={<UiText name="pianoTitle" />}
          onClose={() => setDetail(null)}
        >
          <div className="piano-detail">
            <p className="eyebrow">
              <UiText name="selectedPerformances" />
            </p>
            <p>
              <FieldText object={data.piano} field="description">
                {readable(data.piano.description, samples)}
              </FieldText>
            </p>
            {visible(data.piano.performances, samples).map((piece, index) => (
              <article className="performance" key={piece.id}>
                <span className="mono performance-number">
                  <UiText
                    name="performanceNumber"
                    values={{ number: String(index + 1).padStart(2, "0") }}
                  />
                </span>
                <div>
                  <h3>
                    <FieldText object={piece} field="title" />
                    {piece.sample && (
                      <span className="sample-label">
                        <UiText name="sample" />
                      </span>
                    )}
                  </h3>
                  <p className="muted">
                    <FieldText object={piece} field="composer" />
                    <MetadataSeparator />
                    <FieldText object={piece} field="date" />
                  </p>
                  <p>
                    <FieldText object={piece} field="description" />
                  </p>
                  {piece.audio && (
                    <MediaPlayer
                      kind="audio"
                      src={piece.audio}
                      title={`${piece.title} audio`}
                      transcript={piece.transcript}
                      textSource={piece}
                    />
                  )}
                  {piece.video && (
                    <MediaPlayer
                      kind="video"
                      src={piece.video}
                      title={`${piece.title} video`}
                      captions={piece.captions}
                      transcript={piece.transcript}
                      textSource={piece}
                    />
                  )}
                </div>
              </article>
            ))}
            {!visible(data.piano.performances, samples).length && (
              <p className="muted">
                <UiText name="performancesComingSoon" />
              </p>
            )}
          </div>
        </Modal>
      )}
      {detail?.type === "admin" && (
        <Modal
          title={<UiText name="administratorAccess" />}
          size="small"
          onClose={() => setDetail(null)}
        >
          {loadHostedLogin ? (
            <AsyncPanel
              load={loadHostedLogin}
              loading={
                <div className="empty-state">
                  <UiText name="openingLocalEditor" />
                </div>
              }
              componentProps={{
                onAuthenticated: (session) => {
                  setOwnerSession(session);
                  setDetail(null);
                  setEditorSection("profile");
                  setEditing(true);
                  setPreviewing(false);
                  setEditorOpen(true);
                },
              }}
            />
          ) : (
            <div className="admin-panel">
              <LockKeyhole size={28} />
              <h3>
                <UiText name="onlineEditingIsNotConfigured" />
              </h3>
              <p>
                <UiText name="visitorsCanExploreThePortfolioFreelySecureAdministrator" />
              </p>
              <AdministratorFields />
              <button className="button" disabled>
                <UiText name="signInUnavailable" keepAccessible />
              </button>
              <p className="muted">
                <UiText name="toEditNowRunTheWebsiteLocallyAnd" />
              </p>
            </div>
          )}
        </Modal>
      )}
      {detail?.type === "security" && loadOwnerSecurity && (
        <Modal
          title={<UiText name="accountSecurity" />}
          size="small"
          onClose={() => setDetail(null)}
        >
          <AsyncPanel
            load={loadOwnerSecurity}
            loading={
              <div className="empty-state">
                <UiText name="openingLocalEditor" />
              </div>
            }
            componentProps={{
              session: ownerSession,
              onSessionChange: setOwnerSession,
              onSignedOut: (signedOut: HostedSession) => {
                if (ownerSessionRef.current.csrfToken !== signedOut.csrfToken)
                  return;
                setOwnerSession({ authenticated: false, hasPasskeys: false });
                setEditing(false);
                setEditorOpen(false);
                setPreviewing(false);
                setDetail(null);
              },
            }}
          />
        </Modal>
      )}
      {activeDocument && (
        <Modal
          title={<FieldText object={activeDocument} field="title" />}
          accessibleLabel={activeDocument.title.trim() || "Document preview"}
          className="document-modal"
          onClose={() => setDocument(null)}
        >
          <DocumentViewerFrame resource={activeDocument} />
        </Modal>
      )}
      {activeGallery && (
        <Lightbox
          photos={activeGallery.photos}
          index={activeGallery.index}
          onIndex={(index) => setLightbox(activeGallery.select(index))}
          onClose={() => setLightbox(null)}
        />
      )}
      {external && (
        <Modal
          title={
            <UiText name="visitExternal" values={{ name: external.name }} />
          }
          size="small"
          onClose={() => setExternal(null)}
        >
          <div className="external-preview">
            <ArrowUpRight size={30} />
            <p>
              <UiText name="thisLinkOpensAnExternalWebsiteInA" />
            </p>
            <p className="external-url mono">
              <UiText name="externalAddress" values={{ url: external.url }} />
            </p>
            {(/example|placeholder|your-/i.test(external.url) ||
              /^https:\/\/(www\.)?(linkedin|github|youtube)\.com\/?$/i.test(
                external.url,
              )) && (
              <p className="sample-label">
                <UiText name="sampleLinkReplaceWithYourProfile" />
              </p>
            )}
            <a
              className="button"
              href={external.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setExternal(null)}
            >
              <UiText
                name="openExternal"
                values={{ name: external.name }}
                keepAccessible
              />
              <ArrowUpRight size={16} />
            </a>
          </div>
        </Modal>
      )}
      {editorOpen && loadEditor && (
        <Modal
          title={<UiText name="portfolioEditor" />}
          onClose={() => setEditorOpen(false)}
        >
          <AsyncPanel
            load={loadEditor}
            loading={
              <div className="empty-state">
                <UiText name="openingLocalEditor" />
              </div>
            }
            componentProps={{
              data,
              onChange: setData,
              onSaved: acceptSaved,
              savedData,
              section: editorSection,
              onPreview: () => {
                setEditorOpen(false);
                setPreviewing(true);
              },
              onInlineEdit: () => {
                setEditorOpen(false);
                setEditing(true);
                setPreviewing(false);
              },
              onExit: () => {
                setEditorOpen(false);
                setEditing(false);
                setPreviewing(false);
              },
            }}
          />
        </Modal>
      )}
    </TypographyProvider>
  );
}
