/**
 * Inline theme bootstrap executed before first paint so a stored dark theme
 * never flashes light. Keep the storage key in sync with THEME_STORAGE_KEY in
 * src/components/PlannerApp.tsx.
 *
 * This module must stay free of React/Next imports: it is imported by both the
 * server layout and the static-route test suite.
 */
export const THEME_STORAGE_KEY = 'sanguche:theme';

export const THEME_INIT_SCRIPT = `(function(){try{if(localStorage.getItem('${THEME_STORAGE_KEY}')==='dark'){document.documentElement.removeAttribute('data-theme');}else{document.documentElement.setAttribute('data-theme','light');}}catch(e){}})();`;
