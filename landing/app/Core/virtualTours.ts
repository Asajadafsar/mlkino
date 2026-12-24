import type {PropertyType} from './types';

export type VirtualTourLinks = Partial<Record<'virtualTour' | 'telegram' | 'instagram' | 'eitaa', string>>;

export function tourUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? url.href : undefined;
  } catch {return undefined;}
}

export function virtualTourLinks(data: Pick<PropertyType, 'virtualTourUrl' | 'externalLinks'>): VirtualTourLinks {
  const links: VirtualTourLinks = {};
  for (const key of ['telegram', 'instagram', 'eitaa'] as const) {
    const url = tourUrl(data.virtualTourUrl?.[key]);
    if (url) links[key] = url;
  }
  const direct = tourUrl(data.externalLinks?.virtualTour);
  if (direct) links.virtualTour = direct;
  return links;
}
