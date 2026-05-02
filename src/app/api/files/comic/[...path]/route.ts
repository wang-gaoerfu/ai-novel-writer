import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import { getSafeFilePath } from '@/lib/storage/comic-storage';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: pathSegments } = await params;
  const relativePath = pathSegments.join('/');

  const absolutePath = getSafeFilePath(relativePath);
  if (!absolutePath) {
    return NextResponse.json({ error: '非法路径' }, { status: 403 });
  }

  try {
    const fileBuffer = await fs.readFile(absolutePath);

    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return NextResponse.json({ error: '文件不存在' }, { status: 404 });
  }
}
