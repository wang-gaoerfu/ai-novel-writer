import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const project = await prisma.scriptProject.findFirst({
    where: { id, userId: session.user.id },
    include: {
      scenes: {
        include: { source: { select: { chapterTitle: true } } },
        orderBy: { order: 'asc' },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  }

  const panels = project.scenes.map((scene) => ({
    sceneId: scene.id,
    sceneNumber: scene.sceneNumber,
    title: scene.title,
    chapterTitle: scene.source?.chapterTitle || null,
    imagePath: scene.comicImagePath ? `/api/files/${scene.comicImagePath}` : null,
    imagePrompt: scene.comicImagePrompt,
    caption: scene.comicCaption,
    status: scene.comicStatus || 'pending',
  }));

  // Group stats by chapter, preserving scene order
  const chapterMap = new Map<string | null, { total: number; completed: number; failed: number; generating: number }>();
  for (const scene of project.scenes) {
    const key = scene.source?.chapterTitle || null;
    const current = chapterMap.get(key) || { total: 0, completed: 0, failed: 0, generating: 0 };
    current.total++;
    if (scene.comicStatus === 'completed') current.completed++;
    if (scene.comicStatus === 'failed') current.failed++;
    if (scene.comicStatus === 'prompting' || scene.comicStatus === 'generating') current.generating++;
    chapterMap.set(key, current);
  }

  const seenChapters = new Set<string | null>();
  const chapters: Array<{
    chapterTitle: string | null;
    displayName: string;
    totalScenes: number;
    completedScenes: number;
    failedScenes: number;
    status: 'none' | 'generating' | 'completed' | 'partial';
  }> = [];

  for (const scene of project.scenes) {
    const key = scene.source?.chapterTitle || null;
    if (seenChapters.has(key)) continue;
    seenChapters.add(key);

    const stats = chapterMap.get(key)!;
    let status: 'none' | 'generating' | 'completed' | 'partial';
    if (stats.completed === stats.total) {
      status = 'completed';
    } else if (stats.generating > 0) {
      status = 'generating';
    } else if (stats.completed > 0) {
      status = 'partial';
    } else {
      status = 'none';
    }

    chapters.push({
      chapterTitle: key,
      displayName: key || '独立场景',
      totalScenes: stats.total,
      completedScenes: stats.completed,
      failedScenes: stats.failed,
      status,
    });
  }

  const totalCompleted = panels.filter((p) => p.status === 'completed').length;

  return NextResponse.json({
    projectId: project.id,
    title: project.title,
    chapters,
    panels,
    totalScenes: panels.length,
    completedScenes: totalCompleted,
  });
}
