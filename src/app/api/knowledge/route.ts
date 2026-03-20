import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { z } from "zod"
import {
  addKnowledgeToVector,
  deleteKnowledgeVector,
  isVectorDBAvailable,
} from "@/lib/vector/chroma"

// 获取知识库列表
export async function GET(request: NextRequest) {
  try {
    const session = await auth()
    if (!session) {
      return NextResponse.json({ message: "未登录" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const projectId = searchParams.get("projectId")
    const type = searchParams.get("type")

    const where: any = { userId: session.user.id }
    if (projectId) where.projectId = projectId
    if (type) where.entryType = type

    const entries = await prisma.knowledgeEntry.findMany({
      where,
      orderBy: { createdAt: "desc" },
    })

    // 计算统计信息
    const stats = {
      total: entries.length,
      character: entries.filter(e => e.entryType === "character").length,
      world: entries.filter(e => e.entryType === "world").length,
      plot: entries.filter(e => e.entryType === "plot").length,
      scene: entries.filter(e => e.entryType === "scene").length,
      dialogue: entries.filter(e => e.entryType === "dialogue").length,
    }

    return NextResponse.json({ entries, stats })
  } catch (error) {
    console.error("Get knowledge error:", error)
    return NextResponse.json({ message: "获取知识库失败" }, { status: 500 })
  }
}

// 创建知识条目
const createSchema = z.object({
  projectId: z.string().optional(),
  entryType: z.enum(["character", "world", "plot", "scene", "dialogue"]),
  title: z.string().min(1).max(200),
  content: z.any(),
  tags: z.array(z.string()).optional(),
})

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session) {
      return NextResponse.json({ message: "未登录" }, { status: 401 })
    }

    const body = await request.json()
    const { projectId, entryType, title, content, tags } = createSchema.parse(body)

    // 创建数据库记录
    const entry = await prisma.knowledgeEntry.create({
      data: {
        userId: session.user.id,
        projectId: projectId || null,
        entryType,
        title,
        content,
        tags: tags || [],
      },
    })

    // 同步到向量数据库（异步执行，不阻塞响应）
    if (projectId) {
      (async () => {
        try {
          const vectorAvailable = await isVectorDBAvailable()
          if (vectorAvailable) {
            // 构建内容文本
            let contentText = ""
            if (typeof content === "string") {
              contentText = content
            } else if (content?.description) {
              contentText = content.description
            } else {
              contentText = JSON.stringify(content)
            }

            await addKnowledgeToVector(projectId, {
              id: entry.id,
              entryId: entry.id,
              entryType: entryType as "character" | "world" | "plot" | "scene" | "dialogue",
              title,
              content: contentText,
              metadata: {
                tags: tags || [],
                createdAt: entry.createdAt.toISOString(),
              },
            })
            console.log(`[Vector] Added knowledge entry ${entry.id} to vector store`)
          }
        } catch (error) {
          console.error("[Vector] Failed to add to vector store:", error)
          // 向量存储失败不影响主流程
        }
      })()
    }

    return NextResponse.json({ entry }, { status: 201 })
  } catch (error) {
    console.error("Create knowledge error:", error)

    if (error instanceof z.ZodError) {
      const zodError = error as unknown as { errors: Array<{ message: string }> }
      return NextResponse.json(
        { message: zodError.errors[0]?.message || "参数错误" },
        { status: 400 }
      )
    }

    return NextResponse.json({ message: "创建知识条目失败" }, { status: 500 })
  }
}

// 更新知识条目
export async function PUT(request: NextRequest) {
  try {
    const session = await auth()
    if (!session) {
      return NextResponse.json({ message: "未登录" }, { status: 401 })
    }

    const body = await request.json()
    const { id, title, content, tags } = body

    if (!id) {
      return NextResponse.json({ message: "缺少条目ID" }, { status: 400 })
    }

    // 获取原条目
    const existingEntry = await prisma.knowledgeEntry.findFirst({
      where: { id, userId: session.user.id },
    })

    if (!existingEntry) {
      return NextResponse.json({ message: "条目不存在" }, { status: 404 })
    }

    // 更新数据库记录
    const entry = await prisma.knowledgeEntry.update({
      where: { id },
      data: {
        title: title || existingEntry.title,
        content: content !== undefined ? content : existingEntry.content,
        tags: tags !== undefined ? tags : existingEntry.tags,
      },
    })

    // 同步到向量数据库（异步执行）
    if (entry.projectId) {
      const projectId = entry.projectId;
      (async () => {
        try {
          const vectorAvailable = await isVectorDBAvailable()
          if (vectorAvailable) {
            const { updateKnowledgeVector } = await import("@/lib/vector/chroma")

            // 构建内容文本
            let contentText = ""
            const entryContent = content !== undefined ? content : existingEntry.content
            if (typeof entryContent === "string") {
              contentText = entryContent
            } else if (entryContent?.description) {
              contentText = entryContent.description
            } else {
              contentText = JSON.stringify(entryContent)
            }

            await updateKnowledgeVector(projectId, {
              id: entry.id,
              entryId: entry.id,
              entryType: entry.entryType as any,
              title: entry.title,
              content: contentText,
              metadata: {
                tags: entry.tags,
                updatedAt: entry.updatedAt.toISOString(),
              },
            })
            console.log(`[Vector] Updated knowledge entry ${entry.id} in vector store`)
          }
        } catch (error) {
          console.error("[Vector] Failed to update in vector store:", error)
        }
      })()
    }

    return NextResponse.json({ entry })
  } catch (error) {
    console.error("Update knowledge error:", error)
    return NextResponse.json({ message: "更新知识条目失败" }, { status: 500 })
  }
}

// 删除知识条目
export async function DELETE(request: NextRequest) {
  try {
    const session = await auth()
    if (!session) {
      return NextResponse.json({ message: "未登录" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (!id) {
      return NextResponse.json({ message: "缺少条目ID" }, { status: 400 })
    }

    // 获取条目信息
    const entry = await prisma.knowledgeEntry.findFirst({
      where: { id, userId: session.user.id },
    })

    if (!entry) {
      return NextResponse.json({ message: "条目不存在" }, { status: 404 })
    }

    // 删除数据库记录
    await prisma.knowledgeEntry.delete({
      where: { id },
    })

    // 从向量数据库删除（异步执行）
    if (entry.projectId) {
      (async () => {
        try {
          const vectorAvailable = await isVectorDBAvailable()
          if (vectorAvailable) {
            await deleteKnowledgeVector(entry.projectId!, id)
            console.log(`[Vector] Deleted knowledge entry ${id} from vector store`)
          }
        } catch (error) {
          console.error("[Vector] Failed to delete from vector store:", error)
        }
      })()
    }

    return NextResponse.json({ message: "删除成功" })
  } catch (error) {
    console.error("Delete knowledge error:", error)
    return NextResponse.json({ message: "删除知识条目失败" }, { status: 500 })
  }
}
