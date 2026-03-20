import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { generateText } from "@/lib/ai/deepseek"

// 设置 API 路由最大执行时间为 5 分钟（用于生成全部知识库）
export const maxDuration = 300

// 提示词模板
const PROMPTS = {
  character: {
    title: "主要人物设定",
    tags: ["AI生成", "人物"],
    prompt: `作为小说创作顾问，请根据以下项目信息，生成3-5个主要人物设定。

项目名称：{{projectTitle}}
项目简介：{{projectDescription}}
题材类型：{{projectGenre}}

请为每个人物提供：
1. 姓名
2. 角色定位（主角/配角/反派等）
3. 外貌特征
4. 性格特点
5. 背景故事

格式要求：
## 人物名称
- 角色：xxx
- 外貌：xxx
- 性格：xxx
- 背景：xxx

请直接输出人物设定，不要有多余的开头和结尾。`
  },
  world: {
    title: "世界观设定",
    tags: ["AI生成", "世界观"],
    prompt: `作为小说创作顾问，请根据以下项目信息，生成世界观设定。

项目名称：{{projectTitle}}
项目简介：{{projectDescription}}
题材类型：{{projectGenre}}

请提供以下世界观要素：
1. 时代背景
2. 地理环境
3. 社会结构
4. 特殊设定（如魔法体系、科技水平等）
5. 主要势力

格式要求：
## 世界观设定

### 时代背景
xxx

### 地理环境
xxx

### 社会结构
xxx

### 特殊设定
xxx

### 主要势力
xxx

请直接输出世界观设定，不要有多余的开头和结尾。`
  },
  plot: {
    title: "核心剧情设定",
    tags: ["AI生成", "剧情"],
    prompt: `作为小说创作顾问，请根据以下项目信息，生成核心剧情设定。

项目名称：{{projectTitle}}
项目简介：{{projectDescription}}
题材类型：{{projectGenre}}

请提供以下剧情要素：
1. 故事主线
2. 核心冲突
3. 3-5个关键转折点
4. 故事高潮预设

格式要求：
## 剧情设定

### 故事主线
xxx

### 核心冲突
xxx

### 关键转折点
1. xxx
2. xxx
3. xxx

### 故事高潮
xxx

请直接输出剧情设定，不要有多余的开头和结尾。`
  },
  scene: {
    title: "场景素材",
    tags: ["AI生成", "场景"],
    prompt: `作为小说创作顾问，请根据以下项目信息，生成5-8个常用场景素材。

项目名称：{{projectTitle}}
项目简介：{{projectDescription}}
题材类型：{{projectGenre}}

请为每个场景提供：
1. 场景名称
2. 环境描写（视觉、听觉、气味等）
3. 氛围营造要点
4. 适合的情节类型

格式要求：
## 场景名称

### 环境描写
xxx

### 氛围要点
xxx

### 适合情节
xxx

请直接输出场景素材，不要有多余的开头和结尾。`
  },
  dialogue: {
    title: "对话模板",
    tags: ["AI生成", "对话"],
    prompt: `作为小说创作顾问，请根据以下项目信息，生成常用对话模板。

项目名称：{{projectTitle}}
项目简介：{{projectDescription}}
题材类型：{{projectGenre}}

请生成以下类型的对话模板：
1. 主角初次登场
2. 重要人物相遇
3. 冲突对峙场景
4. 情感交流场景
5. 高潮对决场景

格式要求：
## 对话类型

**场景背景**：xxx

**人物**：A、B

**对话示例**：
A："xxx"
B："xxx"

请直接输出对话模板，不要有多余的开头和结尾。`
  }
}

// AI 自动生成知识库
export async function POST(request: NextRequest) {
  console.log("[Knowledge Generate] Starting AI generation...")

  try {
    const session = await auth()
    if (!session) {
      console.log("[Knowledge Generate] Unauthorized - no session")
      return NextResponse.json({ message: "未登录" }, { status: 401 })
    }

    const body = await request.json()
    const { projectId, projectTitle, projectDescription, projectGenre, entryType } = body

    console.log("[Knowledge Generate] Request:", { projectId, projectTitle, projectGenre, entryType })

    if (!projectId) {
      return NextResponse.json({ message: "缺少项目ID" }, { status: 400 })
    }

    // 验证项目所有权
    const project = await prisma.project.findFirst({
      where: { id: projectId, userId: session.user.id },
    })

    if (!project) {
      console.log("[Knowledge Generate] Project not found:", projectId)
      return NextResponse.json({ message: "项目不存在" }, { status: 404 })
    }

    // 准备变量替换
    const variables = {
      projectTitle: projectTitle || "未命名",
      projectDescription: projectDescription || "暂无简介",
      projectGenre: projectGenre || "通用"
    }

    // 确定要生成的类型
    const typesToGenerate: string[] = entryType
      ? [entryType]
      : Object.keys(PROMPTS)

    console.log("[Knowledge Generate] Types to generate:", typesToGenerate)

    // 如果是生成单个类型，只删除该类型的AI生成条目
    // 如果是生成全部，删除所有AI生成的条目
    if (entryType) {
      await prisma.knowledgeEntry.deleteMany({
        where: {
          projectId,
          userId: session.user.id,
          entryType,
          tags: { has: "AI生成" },
        },
      })
      console.log("[Knowledge Generate] Deleted existing AI-generated entries for type:", entryType)
    } else {
      await prisma.knowledgeEntry.deleteMany({
        where: {
          projectId,
          userId: session.user.id,
          tags: { has: "AI生成" },
        },
      })
      console.log("[Knowledge Generate] Deleted all existing AI-generated entries")
    }

    const createdEntries = []

    // 生成每种类型的知识库
    for (const type of typesToGenerate) {
      const config = PROMPTS[type as keyof typeof PROMPTS]
      if (!config) {
        console.log("[Knowledge Generate] Unknown type:", type)
        continue
      }

      console.log(`[Knowledge Generate] Generating ${type}...`)

      // 替换提示词中的变量
      const prompt = config.prompt
        .replace(/\{\{projectTitle\}\}/g, variables.projectTitle)
        .replace(/\{\{projectDescription\}\}/g, variables.projectDescription)
        .replace(/\{\{projectGenre\}\}/g, variables.projectGenre)

      try {
        const result = await generateText({
          prompt,
          temperature: 0.8,
          maxTokens: 2500,
        })

        if (result) {
          const entry = await prisma.knowledgeEntry.create({
            data: {
              userId: session.user.id,
              projectId,
              entryType: type,
              title: config.title,
              content: { description: result },
              tags: config.tags,
            },
          })
          createdEntries.push(entry)
          console.log(`[Knowledge Generate] Created ${type} entry, length:`, result.length)
        }
      } catch (error) {
        console.error(`[Knowledge Generate] Failed to generate ${type}:`, error)
        // 继续生成其他类型，不中断
      }
    }

    console.log("[Knowledge Generate] Successfully created", createdEntries.length, "entries")
    return NextResponse.json({
      message: "AI生成完成",
      entries: createdEntries,
    })
  } catch (error) {
    console.error("AI generate knowledge error:", error)
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "AI生成失败" },
      { status: 500 }
    )
  }
}
