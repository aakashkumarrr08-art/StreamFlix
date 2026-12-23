import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Resolve repository root: server/src/config -> ../../..
export const ROOT_DIR = path.resolve(__dirname, '../../..');
export const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
export const POSTERS_DIR = path.join(UPLOADS_DIR, 'posters');
export const VIDEOS_DIR = path.join(UPLOADS_DIR, 'videos');

export function ensureUploadDirectories() {
  for (const dir of [UPLOADS_DIR, POSTERS_DIR, VIDEOS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}
