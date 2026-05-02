# AI 漫画生成功能 - 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在剧本系统中新增漫画生成能力，将每个场景生成为一幅漫画画面，组装为可翻页阅读的漫画。

**Architecture:** 复用现有 ScriptCharacter（角色外观）和 ScriptScene（场景数据），用新的漫画 prompt 模板将场景数据转为 AI 生图 prompt，调用百度 AIGC 生图后下载到本地，按项目/章节组织目录结构，通过 API 路由提供图片访问。

**Tech Stack:** Next.js App Router, Prisma, DeepSeek API (prompt 生成), 百度 AIGC (生图), Server-Sent Events (进度流)

**Spec:** `docs/AI漫画生成功能设计.md`

---

## 文件变更清单

| 操作 | 文件路径 | 职责 |
|------|---------|------|
| 修改 | `prisma/schema.prisma` | ScriptScene/ScriptProject 新增漫画字段 |
| 创建 | `src/lib/storage/comic-storage.ts` | 图片下载、目录管理、路径安全化 |
| 创建 | `src/app/api/files/comic/[...path]/route.ts` | 图片文件访问（安全校验） |
| 创建 | `src/lib/script/comic-prompts.ts` | 漫画生图 prompt 模板 |
| 创建 | `src/app/api/scripts/[id]/comic/route.ts` | GET 获取漫画数据 |
| 创建 | `src/app/api/scripts/[id]/comic/generate/route.ts` | POST 漫画生成（SSE） |
| 创建 | `src/app/api/scripts/[id]/comic/regenerate/route.ts` | POST 单场景重新生成 |
| 创建 | `src/components/comic-reader.tsx` | 漫画阅读器 React 组件 |
| 创建 | `src/app/scripts/[id]/comic/page.tsx` | 漫画阅读器页面 |
| 修改 | `src/app/scripts/[id]/page.tsx` | 添加"生成漫画"入口按钮 |
| 修改 | `.env.local` / `.env.example` | 添加 COMIC_STORAGE_PATH |

---

## Task 1: Prisma Schema 迁移

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: 修改 Schema**

在 `ScriptScene` 模型中（`// ... 现有字段 ...` 之后，`scriptProject` 关系之前）新增：

```prisma
  // ===== 漫画生成 =====
  comicImagePrompt    String?   @db.Text
  comicImagePath      String?
  comicCaption        String?   @db.Text
  comicStatus         String?   @default("pending")
```

在 `ScriptProject` 模型中（`exportCount` 之后，`createdAt` 之前）新增：

```prisma
  // ===== 漫画生成 =====
  comicCoverPath      String?
  comicStatus         String?   @default("none")
```

- [ ] **Step 2: 运行迁移**

```bash
cd D:/my_project/ai-novel-writer
npx prisma migrate dev --name add_comic_fields
npx prisma generate
```

- [ ] **Step 3: 验证迁移成功**

```bash
npx prisma db push
```

Expected: 无错误输出

- [ ] **Step 4: 提交**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(comic): add comic fields to ScriptScene and ScriptProject"
```

---

## Task 2: 漫画图片文件存储工具

**Files:**
- Create: `src/lib/storage/comic-storage.ts`

- [ ] **Step 1: 创建文件存储工具**

```typescript
// src/lib/storage/comic-storage.ts

import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';

const STORAGE_ROOT = process.env.COMIC_STORAGE_PATH || './data';

/**
 * 安全化目录名（去除非法字符）
 */
export function sanitizeDirName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 100)
    || 'untitled';
}

/**
 * 获取漫画存储根目录的绝对路径
 */
export function getComicRoot(): string {
  return path.resolve(STORAGE_ROOT, 'comic');
}

/**
 * 构建场景图片的完整存储路径
 * @param projectTitle 项目标题
 * @param chapterTitle 章节标题（可选，无则归入 standalone）
 * @param sceneNumber 场景序号
 */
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

/**
 * 确保目录存在
 */
async function ensureDir(filePath: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
}

/**
 * 从 URL 下载图片并保存到本地
 * @returns 保存的相对路径
 */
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

/**
 * 删除单个漫画图片
 */
export async function deleteComicImage(relativePath: string): Promise<void> {
  const absolute = path.resolve(STORAGE_ROOT, relativePath);
  try {
    await fs.unlink(absolute);
  } catch {
    // 文件不存在则忽略
  }
}

/**
 * 验证路径安全（防止目录遍历）
 */
export function isPathSafe(requestedPath: string): boolean {
  const root = path.resolve(STORAGE_ROOT, 'comic');
  const resolved = path.resolve(STORAGE_ROOT, requestedPath);
  return resolved.startsWith(root);
}

/**
 * 获取文件的绝对路径（带安全校验）
 */
export function getSafeFilePath(requestedPath: string): string | null {
  if (!isPathSafe(requestedPath)) return null;
  return path.resolve(STORAGE_ROOT, requestedPath);
}
```

- [ ] **Step 2: 添加环境变量**

在 `.env.local` 末尾添加：

```
# 漫画图片存储路径
COMIC_STORAGE_PATH=./data
```

在 `.env.example` 末尾添加同样一行。

- [ ] **Step 3: 创建 data 目录并 gitignore**

在项目根目录的 `.gitignore` 中确认有 `/data` 条目（没有则添加）。

```bash
mkdir -p D:/my_project/ai-novel-writer/data
```

- [ ] **Step 4: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

Expected: 无错误

- [ ] **Step 5: 提交**

```bash
git add src/lib/storage/comic-storage.ts .env.local .env.example .gitignore
git commit -m "feat(comic): add comic image file storage utility"
```

---

## Task 3: 图片文件访问 API 路由

**Files:**
- Create: `src/app/api/files/comic/[...path]/route.ts`

- [ ] **Step 1: 创建文件服务路由**

```typescript
// src/app/api/files/comic/[...path]/route.ts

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
```

- [ ] **Step 2: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

- [ ] **Step 3: 提交**

```bash
git add src/app/api/files/
git commit -m "feat(comic): add comic image file serving API route"
```

---

## Task 4: 漫画 Prompt 模板

**Files:**
- Create: `src/lib/script/comic-prompts.ts`

- [ ] **Step 1: 创建漫画 prompt 模板**

```typescript
// src/lib/script/comic-prompts.ts

export const SYSTEM_PROMPT_COMIC_ARTIST = `你是一位专业的 AI 漫画视觉设计师。你的任务是将小说场景转化为适合 AI 生图的提示词。

核心规则：
1. 每张图必须是完整的单个画面，不要宫格、不要分格
2. 角色外观必须与设定完全一致，每次重复相同描述
3. 提示词包含：风格 + 场景 + 角色外观 + 动作 + 表情 + 背景 + 色调 + 质感

输出必须严格遵循 YAML 格式。`;

interface SceneData {
  title: string;
  location: string | null;
  timeOfDay: string | null;
  mood: string | null;
  weather: string | null;
  lighting: string | null;
  description: string | null;
}

interface CharacterData {
  name: string;
  appearance: string;
}

export function getComicPromptGenerationPrompt(
  scene: SceneData,
  characters: CharacterData[]
): string {
  const characterDescriptions = characters
    .map((c) => `- ${c.name}：${c.appearance}`)
    .join('\n');

  return `请为以下场景生成 AI 漫画生图提示词。

## 角色设定
${characterDescriptions || '无角色信息'}

## 场景信息
- 标题：${scene.title}
- 地点：${scene.location || '未指定'}
- 时间：${scene.timeOfDay || '未指定'}
- 氛围：${scene.mood || '未指定'}
- 天气：${scene.weather || '未指定'}
- 光线：${scene.lighting || '未指定'}
- 场景描述：
${scene.description || '无描述'}

## 任务要求
1. 根据场景描述，推断角色的具体动作和表情
2. 根据氛围自动选择合适的色调（压抑=冷蓝，温馨=暖黄，悬疑=淡紫，热血=暖橙，释然=金橙）
3. 角色外观必须完整重复，不能省略任何细节
4. 背景要丰富具体，包含光线、天气、环境细节
5. 固定使用"手绘插画质感，故事感强"作为质感描述

## 输出格式（严格 YAML）
\`\`\`yaml
comic_image_prompt: |
  一张[风格]漫画，画面是[完整场景描述]，
  [角色1完整外观]，[具体动作]，[表情]，
  [角色2完整外观]，[具体动作]，[表情]（如有），
  [背景细节]，
  [色调]，手绘插画质感，故事感强
comic_caption: "这一格的对话或旁白文字，提炼自场景描述中最核心的一句话"
\`\`\`

请直接输出 YAML 内容，不要包含其他解释文字。`;
}
```

- [ ] **Step 2: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

- [ ] **Step 3: 提交**

```bash
git add src/lib/script/comic-prompts.ts
git commit -m "feat(comic): add comic prompt generation template"
```

---

## Task 5: 获取漫画数据 API

**Files:**
- Create: `src/app/api/scripts/[id]/comic/route.ts`

- [ ] **Step 1: 创建 GET 接口**

```typescript
// src/app/api/scripts/[id]/comic/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await getServerSession(authOptions);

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
```

- [ ] **Step 2: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

- [ ] **Step 3: 提交**

```bash
git add src/app/api/scripts/[id]/comic/route.ts
git commit -m "feat(comic): add GET comic data API"
```

---

## Task 6: 漫画生成 API（SSE 流式）

**Files:**
- Create: `src/app/api/scripts/[id]/comic/generate/route.ts`

- [ ] **Step 1: 创建漫画生成 API**

```typescript
// src/app/api/scripts/[id]/comic/generate/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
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
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { sceneIds, width = 768, height = 480 } = body;

  // 获取项目
  const project = await prisma.scriptProject.findFirst({
    where: { id, userId: session.user.id },
    include: {
      characters: true,
      scenes: {
        include: { source: { select: { chapterTitle: true } } },
        where: sceneIds?.length ? { id: { in: sceneIds } } : undefined,
        orderBy: { order: 'asc' },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  }

  if (project.scenes.length === 0) {
    return NextResponse.json({ error: '没有可生成的场景' }, { status: 400 });
  }

  // 更新项目状态
  await prisma.scriptProject.update({
    where: { id },
    data: { comicStatus: 'generating' },
  });

  // SSE 流式响应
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
      const total = project.scenes.length;

      try {
        // 构建角色信息
        const characters = project.characters.map((c) => ({
          name: c.name,
          appearance:
            typeof c.appearance === 'object' && c.appearance !== null
              ? (c.appearance as any).visualPrompt ||
                JSON.stringify(c.appearance)
              : c.appearance || c.description || '',
        }));

        for (const scene of project.scenes) {
          try {
            // Step 1: 生成漫画 prompt
            send('progress', {
              sceneId: scene.id,
              sceneNumber: scene.sceneNumber,
              status: 'prompting',
            });

            const promptInput = {
              title: scene.title,
              location: scene.location,
              timeOfDay: scene.timeOfDay,
              mood: scene.mood,
              weather: scene.weather,
              lighting: scene.lighting,
              description: scene.description,
            };

            const promptMessage = getComicPromptGenerationPrompt(promptInput, characters);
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

            // Step 2: 调用百度生图
            send('progress', {
              sceneId: scene.id,
              sceneNumber: scene.sceneNumber,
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

            // Step 3: 下载保存到本地
            const chapterTitle = scene.source?.chapterTitle || null;
            const relativePath = await downloadAndSaveComicImage(
              imageResult.images[0],
              project.title,
              chapterTitle,
              scene.sceneNumber
            );

            // Step 4: 更新数据库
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
              status: 'failed',
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        // 更新项目封面（取第一个完成的场景图片）
        if (completed > 0) {
          const firstCompleted = await prisma.scriptScene.findFirst({
            where: { scriptProjectId: id, comicStatus: 'completed' },
            orderBy: { sceneNumber: 'asc' },
          });
          await prisma.scriptProject.update({
            where: { id },
            data: {
              comicStatus: completed === total ? 'completed' : 'generating',
              comicCoverPath: firstCompleted?.comicImagePath,
            },
          });
        }

        send('done', { total, completed, failed });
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
```

- [ ] **Step 2: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

- [ ] **Step 3: 提交**

```bash
git add src/app/api/scripts/[id]/comic/generate/route.ts
git commit -m "feat(comic): add comic generation API with SSE streaming"
```

---

## Task 7: 单场景重新生成 API

**Files:**
- Create: `src/app/api/scripts/[id]/comic/regenerate/route.ts`

- [ ] **Step 1: 创建重新生成接口**

```typescript
// src/app/api/scripts/[id]/comic/regenerate/route.ts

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

  // 获取场景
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
    // 删除旧图片
    if (scene.comicImagePath) {
      await deleteComicImage(scene.comicImagePath);
    }

    // 生图
    const imageResult = await generateImage(prompt, {
      width: 768,
      height: 480,
      quality: 0,
    });

    if (!imageResult.success || !imageResult.images[0]) {
      throw new Error(imageResult.error || '生图失败');
    }

    // 下载保存
    const chapterTitle = scene.source?.chapterTitle || null;
    const relativePath = await downloadAndSaveComicImage(
      imageResult.images[0],
      (await prisma.scriptProject.findUnique({ where: { id } }))!.title,
      chapterTitle,
      scene.sceneNumber
    );

    // 更新数据库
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
```

- [ ] **Step 2: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

- [ ] **Step 3: 提交**

```bash
git add src/app/api/scripts/[id]/comic/regenerate/route.ts
git commit -m "feat(comic): add single scene comic regeneration API"
```

---

## Task 8: ComicReader 组件

**Files:**
- Create: `src/components/comic-reader.tsx`

- [ ] **Step 1: 创建漫画阅读器组件**

```tsx
// src/components/comic-reader.tsx

'use client';

import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';

interface ComicPanel {
  sceneId: string;
  sceneNumber: number;
  title: string;
  chapterTitle: string | null;
  imagePath: string | null;
  imagePrompt: string | null;
  caption: string | null;
  status: string;
}

interface ComicReaderProps {
  panels: ComicPanel[];
  title: string;
  generating?: boolean;
  generatingSceneNumber?: number;
}

export function ComicReader({ panels, title, generating, generatingSceneNumber }: ComicReaderProps) {
  const completedPanels = panels.filter((p) => p.status === 'completed');
  const [currentPage, setCurrentPage] = useState(0);
  const totalPages = completedPanels.length;

  const prevPage = useCallback(() => setCurrentPage((p) => Math.max(0, p - 1)), []);
  const nextPage = useCallback(() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1)), [totalPages]);

  // 键盘翻页
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prevPage();
      if (e.key === 'ArrowRight') nextPage();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [prevPage, nextPage]);

  // 生成中自动跳到最新完成的页面
  useEffect(() => {
    if (generating && completedPanels.length > 0) {
      setCurrentPage(completedPanels.length - 1);
    }
  }, [generating, completedPanels.length]);

  const panel = completedPanels[currentPage];

  // 生成进度列表
  const renderGeneratingList = () => (
    <div className="space-y-1 text-sm">
      {panels.map((p) => (
        <div
          key={p.sceneId}
          className={`flex items-center gap-2 py-1 px-2 rounded ${
            p.status === 'completed'
              ? 'text-green-600'
              : p.status === 'failed'
              ? 'text-red-500'
              : p.sceneNumber === generatingSceneNumber
              ? 'text-blue-600 font-medium'
              : 'text-muted-foreground'
          }`}
        >
          {p.status === 'completed' && '✓'}
          {p.status === 'failed' && '✗'}
          {p.status === 'generating' && '◉'}
          {p.status === 'prompting' && '◉'}
          {p.status === 'pending' && '○'}
          {' '}
          第{p.sceneNumber}场景 - {p.title}
          {p.status === 'generating' && ' (生图中...)'}
          {p.status === 'prompting' && ' (生成prompt...)'}
          {p.status === 'completed' && ' (完成)'}
          {p.status === 'failed' && ' (失败)'}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#1a1a2e] flex flex-col">
      {/* Header */}
      <div className="fixed top-0 left-0 right-0 bg-gradient-to-r from-[#667eea] to-[#764ba2] px-5 py-3 flex justify-between items-center z-50 shadow-lg">
        <h1 className="text-white text-lg font-medium truncate">{title} - AI漫画</h1>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => window.open(`/api/scripts/${title}/export?format=zip`, '_blank')}
          className="rounded-full"
        >
          打包下载
        </Button>
      </div>

      {/* Main content */}
      <div className="flex-1 pt-20 pb-28 px-5 flex justify-center items-start">
        {totalPages === 0 && !generating ? (
          <div className="text-center text-gray-400 mt-20">
            <p className="text-lg">还没有生成漫画</p>
            <p className="text-sm mt-2">请先在项目页面点击"生成漫画"</p>
          </div>
        ) : generating && totalPages === 0 ? (
          <div className="w-full max-w-md mt-10">
            <p className="text-white text-center mb-4">正在生成漫画...</p>
            {renderGeneratingList()}
          </div>
        ) : panel ? (
          <div className="w-full max-w-[600px]">
            {/* 章节标签 */}
            {panel.chapterTitle && (
              <div className="text-gray-400 text-sm mb-2 text-center">
                {panel.chapterTitle}
              </div>
            )}

            {/* 漫画画面 */}
            {panel.imagePath && (
              <img
                src={panel.imagePath}
                alt={`场景${panel.sceneNumber}: ${panel.title}`}
                className="w-full rounded-xl shadow-2xl"
              />
            )}

            {/* 对话/旁白叠加 */}
            {panel.caption && (
              <div className="mt-3 bg-black/60 text-white px-4 py-3 rounded-lg text-center">
                {panel.caption}
              </div>
            )}

            {/* 生成进度列表（生成中显示） */}
            {generating && (
              <div className="mt-6 bg-white/5 rounded-lg p-4 max-h-64 overflow-y-auto">
                {renderGeneratingList()}
              </div>
            )}

            {/* 页码 */}
            <div className="text-center text-gray-500 mt-4 text-sm">
              {currentPage + 1} / {totalPages}
            </div>
          </div>
        ) : null}
      </div>

      {/* 进度条 */}
      {totalPages > 0 && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 w-[200px] h-1 bg-white/20 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#667eea] transition-all duration-300"
            style={{ width: `${totalPages > 0 ? ((currentPage + 1) / totalPages) * 100 : 0}%` }}
          />
        </div>
      )}

      {/* 翻页控制 */}
      {totalPages > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex gap-4 bg-white/95 px-6 py-3 rounded-full shadow-xl">
          <button
            onClick={prevPage}
            disabled={currentPage === 0}
            className="text-[#667eea] font-medium disabled:text-gray-300 disabled:cursor-not-allowed hover:underline"
          >
            ◀ 上一页
          </button>
          <span className="text-gray-400 flex items-center">
            {currentPage + 1} / {totalPages}
          </span>
          <button
            onClick={nextPage}
            disabled={currentPage >= totalPages - 1}
            className="text-[#667eea] font-medium disabled:text-gray-300 disabled:cursor-not-allowed hover:underline"
          >
            下一页 ▶
          </button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

- [ ] **Step 3: 提交**

```bash
git add src/components/comic-reader.tsx
git commit -m "feat(comic): add ComicReader component with page navigation"
```

---

## Task 9: 漫画阅读器页面

**Files:**
- Create: `src/app/scripts/[id]/comic/page.tsx`

- [ ] **Step 1: 创建漫画页面**

```tsx
// src/app/scripts/[id]/comic/page.tsx

'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ComicReader } from '@/components/comic-reader';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

interface ComicPanel {
  sceneId: string;
  sceneNumber: number;
  title: string;
  chapterTitle: string | null;
  imagePath: string | null;
  imagePrompt: string | null;
  caption: string | null;
  status: string;
}

interface ComicData {
  projectId: string;
  title: string;
  comicStatus: string;
  totalScenes: number;
  completedScenes: number;
  panels: ComicPanel[];
}

export default function ComicPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [data, setData] = useState<ComicData | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generatingSceneNumber, setGeneratingSceneNumber] = useState<number | undefined>();

  // 加载漫画数据
  const fetchComicData = useCallback(async () => {
    const res = await fetch(`/api/scripts/${projectId}/comic`);
    if (res.ok) {
      const json = await res.json();
      setData(json);
      if (json.comicStatus !== 'generating') {
        setGenerating(false);
      }
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    fetchComicData();
  }, [fetchComicData]);

  // 生成漫画（SSE）
  const handleGenerate = async () => {
    setGenerating(true);
    setData((prev) => prev ? { ...prev, comicStatus: 'generating' } : prev);

    const res = await fetch(`/api/scripts/${projectId}/comic/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ width: 768, height: 480 }),
    });

    if (!res.ok || !res.body) {
      setGenerating(false);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6));

            if (event.sceneNumber) {
              setGeneratingSceneNumber(event.sceneNumber);
            }

            // 实时更新面板状态
            setData((prev) => {
              if (!prev) return prev;
              const panels = prev.panels.map((p) =>
                p.sceneId === event.sceneId
                  ? {
                      ...p,
                      status: event.status || p.status,
                      imagePath: event.imagePath || p.imagePath,
                      imagePrompt: event.imagePrompt || p.imagePrompt,
                      caption: event.caption || p.caption,
                    }
                  : p
              );
              return {
                ...prev,
                panels,
                completedScenes: panels.filter((p) => p.status === 'completed').length,
              };
            });
          } catch {
            // 忽略解析错误
          }
        }
      }
    }

    setGenerating(false);
    setGeneratingSceneNumber(undefined);
    fetchComicData();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">加载中...</p>
      </div>
    );
  }

  const hasImages = data?.panels.some((p) => p.status === 'completed');

  return (
    <div className="min-h-screen">
      {!hasImages && !generating ? (
        /* 空状态：提示生成 */
        <div className="min-h-screen flex flex-col items-center justify-center gap-4">
          <h2 className="text-2xl font-bold">{data?.title}</h2>
          <p className="text-muted-foreground">
            已有 {data?.totalScenes} 个场景可以生成漫画
          </p>
          <Button
            size="lg"
            onClick={handleGenerate}
            disabled={!data || data.totalScenes === 0}
          >
            开始生成漫画
          </Button>
          <Button variant="ghost" onClick={() => router.push(`/scripts/${projectId}`)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            返回项目
          </Button>
        </div>
      ) : (
        /* 漫画阅读器 */
        <ComicReader
          panels={data?.panels || []}
          title={data?.title || ''}
          generating={generating}
          generatingSceneNumber={generatingSceneNumber}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: 类型检查**

```bash
cd D:/my_project/ai-novel-writer && npx tsc --noEmit
```

- [ ] **Step 3: 提交**

```bash
git add src/app/scripts/[id]/comic/page.tsx
git commit -m "feat(comic): add comic reader page with SSE generation"
```

---

## Task 10: 项目详情页添加"生成漫画"入口

**Files:**
- Modify: `src/app/scripts/[id]/page.tsx`

- [ ] **Step 1: 添加入口按钮**

在 `src/app/scripts/[id]/page.tsx` 中，找到 action buttons 区域（搜索 "导出" 按钮附近），在"导出"按钮之前添加：

```tsx
<Button variant="outline" onClick={() => router.push(`/scripts/${project.id}/comic`)}>
  <ImageIcon className="h-4 w-4 mr-2" />
  生成漫画
</Button>
```

确保在文件顶部 import 中添加 `ImageIcon`（来自 lucide-react，名称为 `Image`）：

```tsx
import { ..., Image as ImageIcon } from 'lucide-react'
```

如果 lucide-react 已经有 `Image` import，则用别名 `ImageIcon` 避免与 HTML Image 冲突。

按钮位置：在"开始生成"和"导出"之间。

- [ ] **Step 2: 验证页面可访问**

```bash
cd D:/my_project/ai-novel-writer && npm run dev
```

访问 `http://localhost:5000/scripts/{某个项目id}` 确认按钮出现。

- [ ] **Step 3: 提交**

```bash
git add src/app/scripts/[id]/page.tsx
git commit -m "feat(comic): add comic generation entry button on project detail page"
```

---

## Task 11: 端到端测试

- [ ] **Step 1: 启动开发服务器**

```bash
cd D:/my_project/ai-novel-writer && npm run dev
```

- [ ] **Step 2: 测试完整流程**

1. 打开 `http://localhost:5000/scripts`，选择或创建一个剧本项目
2. 确认项目已完成角色提取和场景拆分
3. 点击"生成漫画"按钮，跳转到漫画页面
4. 点击"开始生成漫画"
5. 观察 SSE 进度更新（场景逐一完成）
6. 生成完成后，翻页浏览所有漫画画面
7. 检查 `data/comic/{项目名}/{章节名}/` 目录下图片文件是否正确保存
8. 检查 `comicImagePath` 数据库字段是否正确

- [ ] **Step 3: 测试重新生成**

1. 在漫画页面，确认已生成的图片
2. 调用 `POST /api/scripts/{id}/comic/regenerate` 传入某个 sceneId
3. 确认图片被替换

- [ ] **Step 4: 最终提交**

确认所有功能正常后：

```bash
git add -A
git commit -m "feat(comic): complete AI comic generation feature

- Comic prompt generation via DeepSeek
- Baidu AIGC image generation with local file storage
- SSE streaming progress
- Comic reader with page navigation
- Organized file storage by project/chapter"
```
