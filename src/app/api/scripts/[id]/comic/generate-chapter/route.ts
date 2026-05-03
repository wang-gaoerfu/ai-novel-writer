import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateImage } from '@/lib/image';
import { downloadAndSaveComicImage } from '@/lib/storage/comic-storage';
import { getComicPromptGenerationPrompt, SYSTEM_PROMPT_COMIC_ARTIST } from '@/lib/script/comic-prompts';
import { parseYAMLResponse, buildDeepSeekRequest } from '@/lib/script/prompts';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { chapterTitle, width = 640, height = 360 } = body;

  const project = await prisma.scriptProject.findFirst({
    where: { id, userId: session.user.id },
    include: {
      characters: true,
    },
  });

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  }

  // Query scenes for the target chapter
  const scenes = await prisma.scriptScene.findMany({
    where: {
      scriptProjectId: id,
      ...(chapterTitle === null
        ? { sourceId: null }
        : {
            source: { chapterTitle: chapterTitle as string },
          }),
    },
    include: { source: { select: { chapterTitle: true } } },
    orderBy: { order: 'asc' },
  });

  type SceneWithSource = (typeof scenes)[number];
  const pendingScenes: SceneWithSource[] = scenes.filter(
    (s) => s.comicStatus !== 'completed'
  );

  if (pendingScenes.length === 0) {
    return NextResponse.json({ error: '该章节没有需要生成的场景' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: any) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      let completed = 0;
      let failed = 0;
      const total = pendingScenes.length;

      try {
        const characters = project.characters.map((c) => ({
          name: c.name,
          appearance:
            typeof c.appearance === 'object' && c.appearance !== null
              ? (c.appearance as any).visualPrompt ||
                JSON.stringify(c.appearance)
              : c.appearance || c.description || '',
        }));

        for (const scene of pendingScenes) {
          try {
            send('progress', {
              sceneId: scene.id,
              sceneNumber: scene.sceneNumber,
              chapterTitle: chapterTitle,
              status: 'prompting',
            });

            // Get completed prompts for style reference (last 5)
            const completedScenes = await prisma.scriptScene.findMany({
              where: {
                scriptProjectId: id,
                comicStatus: 'completed',
                comicImagePrompt: { not: null },
              },
              select: { comicImagePrompt: true },
              orderBy: { order: 'asc' },
              take: 5,
            });
            const previousPrompts = completedScenes
              .map((s) => s.comicImagePrompt)
              .filter((p): p is string => !!p);

            const promptInput = {
              title: scene.title,
              location: scene.location,
              timeOfDay: scene.timeOfDay,
              mood: scene.mood,
              weather: scene.weather,
              lighting: scene.lighting,
              description: scene.description,
            };

            const promptMessage = getComicPromptGenerationPrompt(promptInput, characters, previousPrompts);
            const apiRequest = buildDeepSeekRequest(SYSTEM_PROMPT_COMIC_ARTIST, promptMessage);

            const deepseekUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
            const response = await fetch(`${deepseekUrl}/chat/completions`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
              },
              body: JSON.stringify(apiRequest),
            });

            const aiResult = await response.json();
            const content = aiResult.choices?.[0]?.message?.content || '';
            const parsed = parseYAMLResponse<any>(content);

            const comicImagePrompt = parsed?.comic_image_prompt || '';
            const comicCaption = parsed?.comic_caption || '';

            if (!comicImagePrompt) {
              throw new Error('prompt 生成结果为空');
            }

            send('progress', {
              sceneId: scene.id,
              sceneNumber: scene.sceneNumber,
              chapterTitle: chapterTitle,
              status: 'generating',
            });

            const imageResult = await generateImage(comicImagePrompt, {
              width,
              height,
              quality: 0,
            });

            if (!imageResult.success || !imageResult.images[0]) {
              throw new Error(imageResult.error || '生图失败');
            }

            const sceneChapterTitle = scene.source?.chapterTitle || null;
            const relativePath = await downloadAndSaveComicImage(
              imageResult.images[0],
              project.title,
              sceneChapterTitle,
              scene.sceneNumber
            );

            await prisma.scriptScene.update({
              where: { id: scene.id },
              data: {
                comicImagePrompt,
                comicImagePath: relativePath,
                comicCaption,
                comicStatus: 'completed',
              },
            });

            completed++;
            send('progress', {
              sceneId: scene.id,
              sceneNumber: scene.sceneNumber,
              chapterTitle: chapterTitle,
              status: 'completed',
              imagePath: `/api/files/${relativePath}`,
              imagePrompt: comicImagePrompt,
              caption: comicCaption,
            });
          } catch (err) {
            failed++;
            await prisma.scriptScene.update({
              where: { id: scene.id },
              data: { comicStatus: 'failed' },
            });
            send('progress', {
              sceneId: scene.id,
              sceneNumber: scene.sceneNumber,
              chapterTitle: chapterTitle,
              status: 'failed',
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        send('done', { chapterTitle, total, completed, failed });
      } catch (err) {
        send('error', {
          message: err instanceof Error ? err.message : '未知错误',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
