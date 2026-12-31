import { useEffect, useState } from 'react';

/**
 * Query-string routing (works on any static host without rewrite rules):
 *   ./                      default goal
 *   ./?g=<slug>             goal page            (&lang=fa|ar|en)
 *   ./?g=<slug>&tv          full-screen display for a TV
 *   ./?g=<slug>&edit        score editor for that goal
 *   ./?studio               studio dashboard
 *   ./?studio&new           wizard for a new goal
 *   ./?studio&design=<slug> wizard for an existing goal
 *   ./?studio&settings      studio settings (Asva logos, contact links)
 *   ./?studio&people        accounts and clients
 *   ./?studio&activity      who did what
 *   ./?studio&report=<slug> report of one goal (also with the goal's score password)
 *   ./?invite=<token>       choose a password for a new account
 *   ./?preview              wizard live-preview frame (config via postMessage)
 */
export type Route =
  | { kind: 'goal'; slug: string | null; edit: boolean; tv?: boolean }
  | { kind: 'preview' }
  | { kind: 'studio' }
  | { kind: 'settings' }
  | { kind: 'people' }
  | { kind: 'activity' }
  | { kind: 'report'; slug: string }
  | { kind: 'invite'; token: string }
  | { kind: 'wizard'; slug: string | null };

export function parseRoute(search: string): Route {
  const q = new URLSearchParams(search);
  if (q.has('preview')) return { kind: 'preview' };
  const invite = q.get('invite');
  if (invite) return { kind: 'invite', token: invite };
  if (q.has('studio')) {
    if (q.has('new')) return { kind: 'wizard', slug: null };
    if (q.has('settings')) return { kind: 'settings' };
    if (q.has('people')) return { kind: 'people' };
    if (q.has('activity')) return { kind: 'activity' };
    const report = q.get('report');
    if (report) return { kind: 'report', slug: report };
    const design = q.get('design');
    if (design) return { kind: 'wizard', slug: design };
    return { kind: 'studio' };
  }
  return { kind: 'goal', slug: q.get('g') || null, edit: q.has('edit'), tv: q.has('tv') };
}

export function hrefFor(route: Route, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  if (route.kind === 'goal') {
    if (route.slug) q.set('g', route.slug);
    if (route.edit) q.set('edit', '');
    if (route.tv) q.set('tv', '');
  } else if (route.kind === 'preview') {
    q.set('preview', '');
  } else if (route.kind === 'invite') {
    q.set('invite', route.token);
  } else {
    q.set('studio', '');
    if (route.kind === 'settings' || route.kind === 'people' || route.kind === 'activity') q.set(route.kind, '');
    if (route.kind === 'report') q.set('report', route.slug);
    if (route.kind === 'wizard') {
      if (route.slug) q.set('design', route.slug);
      else q.set('new', '');
    }
  }
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  const s = q.toString().replace(/=(?=&|$)/g, '');
  return `${window.location.pathname}${s ? `?${s}` : ''}`;
}

/** Absolute address of any route. */
export const absoluteUrl = (route: Route) => new URL(hrefFor(route), window.location.href).toString();

/** Absolute shareable URL for a goal page. */
export function goalUrl(slug: string) {
  return absoluteUrl({ kind: 'goal', slug, edit: false });
}

const listeners = new Set<() => void>();

export function navigate(route: Route, extra?: Record<string, string>) {
  window.history.pushState(null, '', hrefFor(route, extra));
  listeners.forEach((l) => l());
  window.scrollTo(0, 0);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.search));
  useEffect(() => {
    const update = () => setRoute(parseRoute(window.location.search));
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return route;
}

/** Preview link of an unpublished draft; its token lets people comment and approve. */
export const draftUrl = (slug: string, token: string) => `${goalUrl(slug)}&draft=${encodeURIComponent(token)}`;
