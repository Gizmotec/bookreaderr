import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(here, '..', '..');
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data', 'config'));
export const LIBRARY_DIR = path.resolve(process.env.LIBRARY_DIR || path.join(ROOT, 'data', 'audiobooks'));
export const DOWNLOADS_DIR = path.resolve(process.env.DOWNLOADS_DIR || path.join(ROOT, 'data', 'downloads'));
export const WEB_DIST = path.resolve(process.env.WEB_DIST || path.join(ROOT, 'web', 'dist'));
export const PORT = Number(process.env.PORT || 8484);
