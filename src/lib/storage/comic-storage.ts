import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';

const STORAGE_ROOT = process.env.COMIC_STORAGE_PATH || './data';

export function sanitizeDirName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 100)
    || 'untitled';
}

export function getComicRoot(): string {
  return path.resolve(STORAGE_ROOT, 'comic');
}

export function buildComicImagePath(
  projectTitle: string,
  chapterTitle: string | null | undefined,
  sceneNumber: number
): { absolute: string; relative: string } {
  const projectDir = sanitizeDirName(projectTitle);
  const chapterDir = chapterTitle ? sanitizeDirName(chapterTitle) : 'standalone';
  const filename = `scene_${String(sceneNumber).padStart(3, '0')}.jpg`;

  const relative = path.join('comic', projectDir, chapterDir, filename);
  const absolute = path.resolve(STORAGE_ROOT, relative);

  return { absolute, relative };
}

async function ensureDir(filePath: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
}

export async function downloadAndSaveComicImage(
  imageUrl: string,
  projectTitle: string,
  chapterTitle: string | null | undefined,
  sceneNumber: number
): Promise<string> {
  const { absolute, relative } = buildComicImagePath(projectTitle, chapterTitle, sceneNumber);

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
  const absolute = path.resolve(STORAGE_ROOT, relativePath);
  try {
    await fs.unlink(absolute);
  } catch {
    // file doesn't exist, ignore
  }
}

export function isPathSafe(requestedPath: string): boolean {
  const root = path.resolve(STORAGE_ROOT, 'comic');
  const resolved = path.resolve(STORAGE_ROOT, requestedPath);
  return resolved.startsWith(root);
}

export function getSafeFilePath(requestedPath: string): string | null {
  if (!isPathSafe(requestedPath)) return null;
  return path.resolve(STORAGE_ROOT, requestedPath);
}
