import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateImage } from '@/lib/image';
import { downloadAndSaveComicImage, deleteComicImage } from '@/lib/storage/comic-storage';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { sceneId, customPrompt } = await request.json();
  if (!sceneId) {
    return NextResponse.json({ error: 'sceneId 必填' }, { status: 400 });
  }

  const scene = await prisma.scriptScene.findFirst({
    where: { id: sceneId, scriptProject: { id, userId: session.user.id } },
    include: { source: { select: { chapterTitle: true } } },
  });

  if (!scene) {
    return NextResponse.json({ error: '场景不存在' }, { status: 404 });
  }

  const prompt = customPrompt || scene.comicImagePrompt;
  if (!prompt) {
    return NextResponse.json({ error: '无可用 prompt，请先生成漫画' }, { status: 400 });
  }

  try {
    if (scene.comicImagePath) {
      await deleteComicImage(scene.comicImagePath);
    }

    const imageResult = await generateImage(prompt, {
      width: 768,
      height: 480,
      quality: 0,
    });

    if (!imageResult.success || !imageResult.images[0]) {
      throw new Error(imageResult.error || '生图失败');
    }

    const chapterTitle = scene.source?.chapterTitle || null;
    const relativePath = await downloadAndSaveComicImage(
      imageResult.images[0],
      (await prisma.scriptProject.findUnique({ where: { id } }))!.title,
      chapterTitle,
      scene.sceneNumber
    );

    await prisma.scriptScene.update({
      where: { id: sceneId },
      data: {
        comicImagePrompt: customPrompt || scene.comicImagePrompt,
        comicImagePath: relativePath,
        comicStatus: 'completed',
      },
    });

    return NextResponse.json({
      success: true,
      imagePath: `/api/files/${relativePath}`,
      imagePrompt: prompt,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '重新生成失败' },
      { status: 500 }
    );
  }
}
