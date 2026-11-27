/**
 * Static assets live in the app's `public/` directory. Prefixing them with
 * Vite's BASE_URL keeps them working when the site is served from a
 * sub-path, such as GitHub Pages' `/yuque-editor/`.
 */
export const baseUrl = import.meta.env.BASE_URL;

export const asset = (path: string) => `${baseUrl}${path.replace(/^\/+/, '')}`;
