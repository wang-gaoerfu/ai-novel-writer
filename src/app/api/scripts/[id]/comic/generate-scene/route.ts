import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateImage } from '@/lib/image';
import { downloadAndSaveComicImage, deleteComicImage } from '@/lib/storage/comic-storage';
import { getShotsPromptGenerationPrompt, SYSTEM_PROMPT_COMIC_ARTIST } from '@/lib/script/comic-prompts';
import { buildDeepSeekRequest } from '@/lib/script/prompts';

const log = (...args: any[]) => console.log('[comic-generate]', ...args);
const logError = (...args: any[]) => console.error('[comic-generate]', ...args);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { sceneId } = await request.json();
  if (!sceneId) {
    return NextResponse.json({ error: 'sceneId 必填' }, { status: 400 });
  }

  log('开始生成, projectId:', id, 'sceneId:', sceneId);

  const project = await prisma.scriptProject.findFirst({
    where: { id, userId: session.user.id },
    include: { characters: true },
  });

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  }

  const scene = await prisma.scriptScene.findFirst({
    where: { id: sceneId, scriptProjectId: id },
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
          order: true,
        },
      },
    },
  });

  if (!scene) {
    return NextResponse.json({ error: '场景不存在' }, { status: 404 });
  }

  log('场景:', scene.title, '分镜数:', scene.shots.length);

  if (scene.shots.length === 0) {
    return NextResponse.json({ error: '该场景没有分镜，无法生成漫画' }, { status: 400 });
  }

  // Mark scene as generating
  await prisma.scriptScene.update({
    where: { id: sceneId },
    data: { comicStatus: 'generating' },
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (type: string, data: any) => {
        const msg = `data: ${JSON.stringify({ type, ...data })}\n\n`;
        log('SSE >>', type, JSON.stringify(data).slice(0, 200));
        controller.enqueue(encoder.encode(msg));
      };

      try {
        // Delete old scene image if exists
        if (scene.comicImagePath) {
          await deleteComicImage(scene.comicImagePath);
          log('已删除旧场景图片:', scene.comicImagePath);
        }

        // Get characters
        const characters = project.characters.map((c) => ({
          name: c.name,
          appearance:
            typeof c.appearance === 'object' && c.appearance !== null
              ? (c.appearance as any).visualPrompt ||
                JSON.stringify(c.appearance)
              : c.appearance || c.description || '',
        }));
        log('角色数:', characters.length);

        // Get style references (last 5 completed prompts from shots)
        const completedShots = await prisma.scriptShot.findMany({
          where: {
            scene: { scriptProjectId: id },
            imagePrompt: { not: null },
          },
          select: { imagePrompt: true },
          orderBy: { order: 'asc' },
          take: 5,
        });
        const previousPrompts = completedShots
          .map((s) => s.imagePrompt)
          .filter((p): p is string => !!p);
        log('风格参考数:', previousPrompts.length);

        // Build shots input for prompt generation
        const shotsInput = scene.shots.map((shot) => {
          const visual = shot.visual
            ? typeof shot.visual === 'string'
              ? shot.visual
              : (shot.visual as any).description || (shot.visual as any).content || ''
            : '';
          const dialogue = shot.audio
            ? typeof shot.audio === 'string'
              ? shot.audio
              : (shot.audio as any).dialogue || ''
            : '';
          const action = shot.audio
            ? typeof shot.audio === 'string'
              ? ''
              : (shot.audio as any).action || ''
            : '';
          return {
            shotNumber: shot.shotNumber,
            shotType: shot.shotType,
            angle: shot.angle,
            visual,
            dialogue,
            action,
            duration: shot.duration,
          };
        });

        // ====== Step 1: Generate prompts for ALL shots in one call ======
        send('status', { step: 'prompting', message: `正在为 ${shotsInput.length} 个分镜生成提示词...` });
        log('Step 1: 开始生成提示词, 分镜数:', shotsInput.length);

        const sceneData = {
          title: scene.title,
          location: scene.location,
          timeOfDay: scene.timeOfDay,
          mood: scene.mood,
          weather: scene.weather,
          lighting: scene.lighting,
          description: scene.description,
        };

        const promptMessage = getShotsPromptGenerationPrompt(sceneData, shotsInput, characters, previousPrompts);
        const apiRequest = buildDeepSeekRequest(SYSTEM_PROMPT_COMIC_ARTIST, promptMessage);

        const deepseekUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
        log('调用 DeepSeek API...');

        const aiResponse = await fetch(`${deepseekUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
          },
          body: JSON.stringify(apiRequest),
        });

        log('DeepSeek 响应状态:', aiResponse.status);

        if (!aiResponse.ok) {
          const errText = await aiResponse.text();
          logError('DeepSeek API 错误:', errText);
          throw new Error(`DeepSeek API 错误: ${aiResponse.status}`);
        }

        const aiResult = await aiResponse.json();
        const content = aiResult.choices?.[0]?.message?.content || '';
        log('DeepSeek 原始返回 (前500字):', content.slice(0, 500));

        // Parse JSON from response (extract from ```json ... ``` block if present)
        let parsed: any = null;
        const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/);
        const jsonStr = jsonMatch ? jsonMatch[1] : content.trim();
        try {
          parsed = JSON.parse(jsonStr);
          log('JSON 解析成功:', JSON.stringify(parsed).slice(0, 500));
        } catch (parseErr) {
          logError('JSON 解析失败, 尝试提取的内容 (前200字):', jsonStr.slice(0, 200));
          throw new Error('AI 返回的 JSON 格式无效，请重试');
        }

        // Extract shots from parsed result
        let shotPrompts: Array<{ shotNumber: string; imagePrompt: string; caption: string }> = [];

        if (parsed?.shots && Array.isArray(parsed.shots)) {
          shotPrompts = parsed.shots.map((s: any) => ({
            shotNumber: s.shot_number || s.shotNumber || '',
            imagePrompt: s.image_prompt || s.imagePrompt || '',
            caption: s.caption || '',
          }));
        } else if (parsed?.comic_image_prompt) {
          // Fallback: old format, single prompt for scene
          log('JSON 解析为旧格式（单提示词），将分配给第一个分镜');
          shotPrompts = [{
            shotNumber: scene.shots[0]?.shotNumber || '1',
            imagePrompt: parsed.comic_image_prompt,
            caption: parsed.comic_caption || '',
          }];
        }

        if (shotPrompts.length === 0 || shotPrompts.every((s) => !s.imagePrompt)) {
          logError('提示词生成结果为空, parsed:', JSON.stringify(parsed));
          throw new Error('提示词生成结果为空');
        }

        log('成功生成提示词数:', shotPrompts.length);

        // Send all prompts to frontend
        send('prompts', { shots: shotPrompts });

        // ====== Step 2: Generate images for each shot ======
        const chapterTitle = scene.source?.chapterTitle || null;
        let completedCount = 0;
        let failedCount = 0;

        for (let i = 0; i < scene.shots.length; i++) {
          const shot = scene.shots[i];
          const shotPrompt = shotPrompts[i] || shotPrompts[0]; // fallback to first prompt if not enough
          const imagePrompt = shotPrompt.imagePrompt;

          if (!imagePrompt) {
            log('分镜', shot.shotNumber, '无提示词，跳过');
            failedCount++;
            continue;
          }

          send('status', {
            step: 'generating',
            message: `正在绘制分镜 ${shot.shotNumber} (${i + 1}/${scene.shots.length})...`,
            shotId: shot.id,
          });

          log(`Step 2.${i + 1}: 生成分镜 ${shot.shotNumber} 图片...`);

          // Mark shot as generating
          await prisma.scriptShot.update({
            where: { id: shot.id },
            data: { status: 'generating', imagePrompt },
          });

          try {
            const imageResult = await generateImage(imagePrompt, {
              width: 640,
              height: 360,
              quality: 0,
            });

            log('分镜', shot.shotNumber, '生图结果:', imageResult.success ? '成功' : '失败', imageResult.error || '');

            if (!imageResult.success || !imageResult.images[0]) {
              throw new Error(imageResult.error || '生图失败');
            }

            const relativePath = await downloadAndSaveComicImage(
              imageResult.images[0],
              project.id,
              chapterTitle,
              scene.sceneNumber,
              shot.order
            );

            log('分镜', shot.shotNumber, '已保存:', relativePath);

            // Update shot record
            await prisma.scriptShot.update({
              where: { id: shot.id },
              data: {
                status: 'generated',
                imagePrompt,
                generatedImageUrl: relativePath,
              },
            });

            completedCount++;

            send('shot_done', {
              shotId: shot.id,
              shotNumber: shot.shotNumber,
              imagePath: `/${relativePath}`,
              imagePrompt,
              caption: shotPrompt.caption,
            });

          } catch (shotErr) {
            logError('分镜', shot.shotNumber, '生图失败:', shotErr);
            await prisma.scriptShot.update({
              where: { id: shot.id },
              data: { status: 'failed', imagePrompt },
            });
            failedCount++;

            send('shot_failed', {
              shotId: shot.id,
              shotNumber: shot.shotNumber,
              error: shotErr instanceof Error ? shotErr.message : '生图失败',
            });
          }
        }

        // Update scene status
        const finalStatus = failedCount === 0 ? 'completed' : (completedCount > 0 ? 'completed' : 'failed');
        await prisma.scriptScene.update({
          where: { id: sceneId },
          data: {
            comicStatus: finalStatus,
            comicImagePrompt: shotPrompts.map((s) => s.imagePrompt).join('\n---\n'),
          },
        });

        log('生成完成! 成功:', completedCount, '失败:', failedCount);

        send('done', {
          sceneId,
          completedCount,
          failedCount,
          totalShots: scene.shots.length,
        });

      } catch (err) {
        logError('生成过程出错:', err);
        await prisma.scriptScene.update({
          where: { id: sceneId },
          data: { comicStatus: 'failed' },
        });
        send('error', { message: err instanceof Error ? err.message : '生成失败' });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
