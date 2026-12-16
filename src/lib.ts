import type { Item } from './types';

/** Public asset paths are relative so a repository subdirectory works on GitHub Pages. */
export const asset = (path: string) => /^(https?:|blob:)/.test(path) ? path : `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
export const visible = <T extends Item>(items: T[], showSamples: boolean) => items.filter(item => !item.hidden && (showSamples || !item.sample));
export const isPlaceholder = (text: string) => /^(sample|placeholder|illustrative)[:\s—–-]/i.test(text);
export const readable = (text: string, showSamples: boolean) => showSamples || !isPlaceholder(text) ? text : '';
export const download = (filename: string, contents: BlobPart, type = 'application/json') => {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
