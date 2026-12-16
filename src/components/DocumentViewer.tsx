import { useEffect, useRef, useState } from 'react';
import { Download, FileWarning, LoaderCircle, Minus, Plus } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Resource } from '../types';
import { asset } from '../lib';

/** PDF.js is split from the homepage and loaded only when a document is opened. */
export default function DocumentViewer({ resource }: { resource: Resource }) {
  const [zoom, setZoom] = useState(1);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (resource.kind !== 'pdf') return;
    let active = true;
    let task: ReturnType<typeof import('pdfjs-dist')['getDocument']> | undefined;
    setError(''); setPdf(null);
    (async () => {
      const pdfjs = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      if (!active) return;
      task = pdfjs.getDocument({ url: asset(resource.src) });
      const document = await task.promise;
      if (active) { setPdf(document); setPageCount(document.numPages); }
    })().catch(() => { if (active) setError('This document could not be displayed. You can download the original below.'); });
    return () => { active = false; void task?.destroy(); };
  }, [resource.src, resource.kind]);
  return <div className="document-viewer">
    <div className="document-toolbar"><span className="mono">{resource.sample ? 'SAMPLE DOCUMENT' : resource.category}{pageCount > 0 && ` · ${pageCount} ${pageCount === 1 ? 'PAGE' : 'PAGES'}`}</span>
      <div className="document-actions">{['pdf','image'].includes(resource.kind) && <><button className="icon-button" aria-label="Zoom out" disabled={zoom <= .5} onClick={() => setZoom(z => Math.max(.5, z - .25))}><Minus size={17}/></button><span className="mono zoom-value">{Math.round(zoom * 100)}%</span><button className="icon-button" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(z => Math.min(3, z + .25))}><Plus size={17}/></button></>}<a className="button button--quiet" href={asset(resource.src)} download><Download size={16}/> Download</a>{resource.original && <a className="button button--quiet" href={asset(resource.original)} download>Original file</a>}</div></div>
    <div className="document-scroll" ref={scroll}>
      {error ? <div className="empty-state"><FileWarning/><p>{error}</p></div> : resource.kind === 'pdf' ? pdf ? <div className="pdf-pages" style={{ width: `${zoom * 100}%` }}>{Array.from({ length: pageCount }, (_, i) => <PdfPage key={`${resource.id}-${i}`} pdf={pdf} number={i + 1} zoom={zoom}/>)}</div> : <div className="empty-state" role="status"><LoaderCircle className="spin"/> Loading document…</div> : resource.kind === 'image' ? <img className="document-image" style={{ width: `${zoom * 100}%` }} src={asset(resource.src)} alt={resource.title}/> : resource.kind === 'video' ? <video controls preload="metadata" src={asset(resource.src)} aria-label={resource.title}/> : <audio controls preload="metadata" src={asset(resource.src)} aria-label={resource.title}/>}
    </div>
  </div>;
}

function PdfPage({ pdf, number, zoom }: { pdf: PDFDocumentProxy; number: number; zoom: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setInView(true); observer.disconnect(); } }, { rootMargin: '400px' });
    observer.observe(container.current!);
    const resize = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    resize.observe(container.current!);
    return () => { observer.disconnect(); resize.disconnect(); };
  }, []);
  useEffect(() => {
    if (!inView) return;
    let canceled = false;
    let rendering: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined;
    (async () => {
      const page = await pdf.getPage(number);
      if (canceled || !canvas.current) return;
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / original.width * Math.min(devicePixelRatio, 2) });
      const element = canvas.current;
      element.width = viewport.width; element.height = viewport.height;
      rendering = page.render({ canvas: element, viewport });
      await rendering.promise;
    })().catch(error => { if (error?.name !== 'RenderingCancelledException' && !canceled) console.warn('PDF page rendering failed', number); });
    return () => { canceled = true; rendering?.cancel(); };
  }, [pdf, number, width, zoom, inView]);
  return <div ref={container} className="pdf-page"><canvas ref={canvas} aria-label={`Page ${number} of ${pdf.numPages}`}/><span className="sr-only">PDF page {number}. Download the document to access its text with your preferred reader.</span></div>;
}
