import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const COMIC_DIR = 'comic';

export function sanitizeDirName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[　-〿＀-￯]/g, '_') // CJK punctuation & fullwidth chars
    .replace(/[^\w\-.]/g, '_') // keep only ASCII word chars, dash, dot
    .replace(/_{2,}/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 100)
    || 'untitled';
}

export function getComicRoot(): string {
  return path.resolve(PUBLIC_DIR, COMIC_DIR);
}

export function buildComicImagePath(
  projectId: string,
  chapterTitle: string | null | undefined,
  sceneNumber: number,
  shotOrder?: number
): { absolute: string; relative: string } {
  const projectDir = sanitizeDirName(projectId);
  const chapterDir = chapterTitle ? sanitizeDirName(chapterTitle) : 'standalone';
  const scenePart = `scene_${String(sceneNumber).padStart(3, '0')}`;
  const filename = shotOrder != null
    ? `${scenePart}_shot_${String(shotOrder).padStart(2, '0')}.jpg`
    : `${scenePart}.jpg`;

  const relative = ['comic', projectDir, chapterDir, filename].join('/');
  const absolute = path.resolve(PUBLIC_DIR, relative.replaceAll('/', path.sep));

  return { absolute, relative };
}

async function ensureDir(filePath: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
}

export async function downloadAndSaveComicImage(
  imageUrl: string,
  projectId: string,
  chapterTitle: string | null | undefined,
  sceneNumber: number,
  shotOrder?: number
): Promise<string> {
  const { absolute, relative } = buildComicImagePath(projectId, chapterTitle, sceneNumber, shotOrder);

  await ensureDir(absolute);

  const response = await axios.get(imageUrl, {
    responseType: 'arraybuffer',
    timeout: 30000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
  });

  await fs.writeFile(absolute, response.data);

  return relative;
}

export async function deleteComicImage(relativePath: string): Promise<void> {
  const absolute = path.resolve(PUBLIC_DIR, relativePath);
  try {
    await fs.unlink(absolute);
  } catch {
    // file doesn't exist, ignore
  }
}

export function isPathSafe(requestedPath: string): boolean {
  const root = path.resolve(PUBLIC_DIR, COMIC_DIR);
  const resolved = path.resolve(PUBLIC_DIR, requestedPath);
  return resolved.startsWith(root);
}

export function getSafeFilePath(requestedPath: string): string | null {
  if (!isPathSafe(requestedPath)) return null;
  return path.resolve(PUBLIC_DIR, requestedPath);
}
