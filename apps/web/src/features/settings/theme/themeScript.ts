import { DB_NAME, DEFAULT_PREFERENCES, type ThemePreference } from '@/lib/db/schema';

export const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Browser UI colors; equal to --color-background in globals.css. */
export const THEME_COLORS = { light: '#fbfbfc', dark: '#08090a' } as const;

export type ResolvedTheme = keyof typeof THEME_COLORS;

export function resolveTheme(theme: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return theme;
}

/** Id of the theme-color tag, which the script creates and ThemeProvider updates. */
export const THEME_COLOR_META_ID = 'theme-color';

export function applyResolvedTheme(resolved: ResolvedTheme): void {
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  document
    .getElementById(THEME_COLOR_META_ID)
    ?.setAttribute('content', THEME_COLORS[resolved]);
}

/**
 * Runs inline before first paint, starting from the default theme. The preference is only in IndexedDB, which is
 * asynchronous, so the page stays hidden until the read finishes or 150 ms pass;
 * browsers keep showing the previous page meanwhile. Opening without a version and
 * aborting any upgrade keeps this from creating a database Dexie has not set up.
 */
export const THEME_SCRIPT = `(function(){
var d=document.documentElement,q=matchMedia(${JSON.stringify(DARK_QUERY)}),c=${JSON.stringify(THEME_COLORS)};
var m=document.createElement('meta');m.id=${JSON.stringify(THEME_COLOR_META_ID)};m.name='theme-color';document.head.appendChild(m);
function apply(t){var k=t==='dark'||(t!=='light'&&q.matches)?'dark':'light';d.classList.toggle('dark',k==='dark');m.content=c[k]}
function show(){d.style.visibility=''}
apply(${JSON.stringify(DEFAULT_PREFERENCES.theme)});
try{
var r=indexedDB.open(${JSON.stringify(DB_NAME)});
d.style.visibility='hidden';setTimeout(show,150);
r.onupgradeneeded=function(){r.transaction.abort()};
r.onerror=function(e){e.preventDefault();show()};
r.onsuccess=function(){var b=r.result;function end(){b.close();show()}
b.onversionchange=function(){b.close()};
try{var g=b.transaction('preferences').objectStore('preferences').get('prefs');
g.onsuccess=function(){if(g.result)apply(g.result.theme);end()};g.onerror=end}catch(e){end()}};
}catch(e){show()}
})()`;
