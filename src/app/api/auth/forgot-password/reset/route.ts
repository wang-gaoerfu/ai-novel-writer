import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import bcrypt from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { verifyCode } from "@/lib/verification"

const resetSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址"),
  code: z.string().length(6, "验证码为6位"),
  password: z.string().min(6, "密码至少6位").max(32, "密码最多32位"),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, code, password } = resetSchema.parse(body)

    // 验证验证码
    if (!verifyCode(email, code)) {
      return NextResponse.json(
        { message: "验证码错误或已过期" },
        { status: 400 }
      )
    }

    // 检查用户是否存在
    const user = await prisma.user.findUnique({
      where: { email },
    })

    if (!user) {
      return NextResponse.json(
        { message: "用户不存在" },
        { status: 404 }
      )
    }

    // 加密新密码
    const hashedPassword = await bcrypt.hash(password, 10)

    // 更新密码
    await prisma.user.update({
      where: { email },
      data: { password: hashedPassword },
    })

    return NextResponse.json({
      message: "密码重置成功",
    })
  } catch (error) {
    console.error("Reset password error:", error)

    if (error instanceof z.ZodError) {
      const zodError = error as unknown as { errors: Array<{ message: string }> }
      return NextResponse.json(
        { message: zodError.errors[0]?.message || "参数错误" },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { message: "重置密码失败" },
      { status: 500 }
    )
  }
}