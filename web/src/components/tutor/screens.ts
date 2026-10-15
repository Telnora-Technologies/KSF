import { LAYOUT_PAGES } from '../shared/GuidePanel';
import { EXTRA_SCREENS_FIELD } from './extra_field';
import { EXTRA_SCREENS_FIELD_ROLES } from './extra_field_roles';
import { EXTRA_SCREENS_ADMIN } from './extra_admin';
import { EXTRA_SCREENS_OFFICE } from './extra_office';
import { EXTRA_SCREENS_RECENT } from './extra_recent';
import { EXTRA_SCREENS_FINANCE } from './extra_finance';
import { EXTRA_SCREENS_TRANSPORT } from './extra_transport';
import { EXTRA_SCREENS_ME } from './extra_me';

// Logical screen keys used by lessons -> the website `?page=` names that can show that screen.
// The first name that exists for the person's role (see LAYOUT_PAGES in GuidePanel) wins; if none
// exists the tutor shows the instruction without a "Take me there" button.
const SCREEN_PAGES: Record<string, string[]> = {
  ...EXTRA_SCREENS_FIELD,
  ...EXTRA_SCREENS_FIELD_ROLES,
  ...EXTRA_SCREENS_ADMIN,
  ...EXTRA_SCREENS_OFFICE,
  ...EXTRA_SCREENS_RECENT,
  ...EXTRA_SCREENS_FINANCE,
  ...EXTRA_SCREENS_TRANSPORT,
  ...EXTRA_SCREENS_ME,
  dashboard: ['dashboard'],
  settings: ['settings'],
  notifications: ['notifications'],
  problems: ['findings'],
  operations: ['operations'],
  roster: ['special-roles'],
  users: ['user-management'],
  attendance: ['attendance'],
  'routine-checks': ['routine-checks'],
  chat: ['chat'],
  'operation-map': ['operation-map'],
  map: ['operation-map'],
  'my-team': ['my-leadership', 'myteam'],
  reports: ['reports'],
  broadcast: ['broadcast', 'communication'],
};

// Every role sidebar has a Chats entry, but LAYOUT_PAGES does not name it.
const CHAT_BASES = ['/admin', '/secretariat', '/inventory', '/m-and-e', '/gideon', '/access-control', '/surveillance', '/crowd-control', '/traffic-unit', '/quick-response', '/transport', '/finance'];

const norm = (s: string) => s.trim().toLowerCase().replace(/_/g, '-');

const pageExists = (base: string, page: string): boolean => {
  if (page === 'dashboard') return base in LAYOUT_PAGES;
  if (page === 'chat') return CHAT_BASES.includes(base);
  return (LAYOUT_PAGES[base] ?? []).includes(page);
};

// The role's base path ("/admin") from the current location.
export const baseOf = (pathname: string): string => `/${pathname.split('/')[1] || ''}`;

// The page name the person is on now ("dashboard" when there is no ?page=).
export const currentPageOf = (search: string): string => new URLSearchParams(search).get('page') || 'dashboard';

// The page name for a logical screen on this role's website, or undefined if it does not exist.
export const pageForScreen = (screen: string, base: string): string | undefined => {
  const key = norm(screen);
  const candidates = SCREEN_PAGES[key] ?? [key];
  return candidates.find((p) => pageExists(base, p));
};

// The URL to open for a screen, or undefined.
export const urlForScreen = (screen: string, base: string): string | undefined => {
  const page = pageForScreen(screen, base);
  if (!page) return undefined;
  return page === 'dashboard' ? base : `${base}?page=${page}`;
};

// Is the person on that screen right now?
export const isOnScreen = (screen: string, pathname: string, search: string): boolean => {
  const base = baseOf(pathname);
  const here = currentPageOf(search);
  const candidates = SCREEN_PAGES[norm(screen)] ?? [norm(screen)];
  return candidates.includes(here) && pageExists(base, here);
};
