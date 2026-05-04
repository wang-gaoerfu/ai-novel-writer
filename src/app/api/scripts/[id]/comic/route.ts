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
        include: {
          source: { select: { chapterTitle: true } },
          shots: {
            orderBy: { order: 'asc' },
            select: {
              id: true,
              shotNumber: true,
              shotType: true,
              angle: true,
              visual: true,
              audio: true,
              duration: true,
              status: true,
              imagePrompt: true,
              generatedImageUrl: true,
              order: true,
            },
          },
        },
        orderBy: { order: 'asc' },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  }

  // Group scenes by chapter
  const chapterMap = new Map<string, {
    chapterTitle: string;
    scenes: Array<{
      id: string;
      sceneNumber: number;
      title: string;
      location: string | null;
      timeOfDay: string | null;
      mood: string | null;
      description: string | null;
      comicStatus: string;
      comicImagePath: string | null;
      comicImagePrompt: string | null;
      comicCaption: string | null;
      shots: Array<{
        id: string;
        shotNumber: string;
        shotType: string;
        angle: string | null;
        visual: any;
        audio: any;
        duration: number;
        status: string;
        imagePrompt: string | null;
        generatedImageUrl: string | null;
        order: number;
      }>;
    }>;
  }>();

  for (const scene of project.scenes) {
    const key = scene.source?.chapterTitle || '独立场景';
    if (!chapterMap.has(key)) {
      chapterMap.set(key, { chapterTitle: key, scenes: [] });
    }
    chapterMap.get(key)!.scenes.push({
      id: scene.id,
      sceneNumber: scene.sceneNumber,
      title: scene.title,
      location: scene.location,
      timeOfDay: scene.timeOfDay,
      mood: scene.mood,
      description: scene.description,
      comicStatus: scene.comicStatus || 'pending',
      comicImagePath: scene.comicImagePath ? `/${scene.comicImagePath}` : null,
      comicImagePrompt: scene.comicImagePrompt,
      comicCaption: scene.comicCaption,
      shots: scene.shots.map((shot) => ({
        id: shot.id,
        shotNumber: shot.shotNumber,
        shotType: shot.shotType,
        angle: shot.angle,
        visual: shot.visual,
        audio: shot.audio,
        duration: shot.duration,
        status: shot.status,
        imagePrompt: shot.imagePrompt,
        generatedImageUrl: shot.generatedImageUrl ? `/${shot.generatedImageUrl}` : null,
        order: shot.order,
      })),
    });
  }

  const chapters = Array.from(chapterMap.values());
  const totalScenes = project.scenes.length;
  const completedScenes = project.scenes.filter((s) => s.comicStatus === 'completed').length;

  return NextResponse.json({
    projectId: project.id,
    title: project.title,
    chapters,
    totalScenes,
    completedScenes,
  });
}
