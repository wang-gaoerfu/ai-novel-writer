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
    select: {
      id: true,
      title: true,
      comicStatus: true,
      comicCoverPath: true,
      scenes: {
        include: {
          source: { select: { chapterTitle: true } },
        },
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
    imagePath: scene.comicImagePath
      ? `/api/files/${scene.comicImagePath}`
      : null,
    imagePrompt: scene.comicImagePrompt,
    caption: scene.comicCaption,
    status: scene.comicStatus || 'pending',
  }));

  const completedCount = panels.filter((p) => p.status === 'completed').length;

  return NextResponse.json({
    projectId: project.id,
    title: project.title,
    comicStatus: project.comicStatus || 'none',
    totalScenes: panels.length,
    completedScenes: completedCount,
    panels,
  });
}
