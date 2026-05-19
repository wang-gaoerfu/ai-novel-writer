import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY)

const from = process.env.EMAIL_FROM || 'noreply@aigcdv.site'

// 生成验证码
export function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString()
}

type EmailType = 'register' | 'login' | 'reset_password'

const typeText: Record<EmailType, string> = {
  register: '注册账号',
  login: '登录验证',
  reset_password: '重置密码',
}

const typeDesc: Record<EmailType, string> = {
  register: '感谢您选择墨飞小说创造！请使用以下验证码完成账号注册：',
  login: '您正在进行登录验证，请使用以下验证码：',
  reset_password: '您正在重置密码，请使用以下验证码：',
}

// 发送验证码邮件
export async function sendVerificationCode(
  email: string,
  code: string,
  type: EmailType = 'register'
) {
  const subject = `【墨飞小说创造】${typeText[type]} - 验证码 ${code}`
  const expireMinutes = 10

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="margin: 0; padding: 0; background-color: #f4f7fa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f7fa; padding: 40px 20px;">
        <tr>
          <td align="center">
            <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 520px; background: #ffffff; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
              <!-- Header -->
              <tr>
                <td style="padding: 40px 40px 30px; text-align: center; background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #a855f7 100%); border-radius: 16px 16px 0 0;">
                  <div style="font-size: 32px; margin-bottom: 8px;">📖</div>
                  <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700; letter-spacing: -0.5px;">墨飞小说创造</h1>
                  <p style="margin: 8px 0 0; color: rgba(255,255,255,0.85); font-size: 14px;">AI 智能小说创作平台</p>
                </td>
              </tr>

              <!-- Body -->
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px; color: #1f2937; font-size: 20px; font-weight: 600;">${typeText[type]}</h2>
                  <p style="margin: 0 0 24px; color: #6b7280; font-size: 15px; line-height: 1.6;">${typeDesc[type]}</p>

                  <!-- Verification Code Box -->
                  <div style="background: linear-gradient(135deg, #f0f9ff 0%, #faf5ff 100%); border: 2px dashed #c7d2fe; border-radius: 12px; padding: 28px; text-align: center; margin: 24px 0;">
                    <div style="font-size: 36px; font-weight: 700; color: #6366f1; letter-spacing: 12px; font-family: 'Courier New', monospace;">${code}</div>
                  </div>

                  <!-- Expire Notice -->
                  <div style="background: #fef3c7; border-radius: 8px; padding: 12px 16px; margin: 24px 0;">
                    <p style="margin: 0; color: #92400e; font-size: 13px;">
                      ⏱️ 验证码将在 <strong>${expireMinutes} 分钟</strong>后失效，请尽快使用
                    </p>
                  </div>

                  <!-- Security Notice -->
                  <p style="margin: 24px 0 0; color: #9ca3af; font-size: 13px; line-height: 1.6;">
                    🔒 如果这不是您本人的操作，请忽略此邮件，您的账号仍然安全。
                  </p>
                </td>
              </tr>

              <!-- Footer -->
              <tr>
                <td style="padding: 24px 40px; background: #f9fafb; border-radius: 0 0 16px 16px; border-top: 1px solid #e5e7eb;">
                  <p style="margin: 0 0 8px; color: #6b7280; font-size: 12px; text-align: center;">
                    墨飞小说创造 - AI 赋能创作
                  </p>
                  <p style="margin: 0; color: #9ca3af; font-size: 11px; text-align: center;">
                    此邮件由系统自动发送，请勿直接回复
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `

  try {
    const { error } = await resend.emails.send({
      from,
      to: email,
      subject,
      html,
    })

    if (error) {
      console.error(`[Email] 发送失败: ${email}`, error.message)
      throw error
    }

    console.log(`[Email] 验证码邮件已发送: ${email}`)
  } catch (error: any) {
    console.error(`[Email] 发送异常: ${email}`, error.message)
    throw error
  }
}

// 发送欢迎邮件
export async function sendWelcomeEmail(email: string, name?: string) {
  const subject = '欢迎加入墨飞小说创造'
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="margin: 0; padding: 0; background-color: #f4f7fa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f7fa; padding: 40px 20px;">
        <tr>
          <td align="center">
            <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 520px; background: #ffffff; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
              <tr>
                <td style="padding: 40px 40px 30px; text-align: center; background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #a855f7 100%); border-radius: 16px 16px 0 0;">
                  <div style="font-size: 32px; margin-bottom: 8px;">📖</div>
                  <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">欢迎加入！</h1>
                  <p style="margin: 8px 0 0; color: rgba(255,255,255,0.85); font-size: 14px;">AI 智能小说创作平台</p>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px; color: #1f2937; font-size: 20px; font-weight: 600;">您好${name ? `，${name}` : ''}，</h2>
                  <p style="margin: 0 0 24px; color: #6b7280; font-size: 15px; line-height: 1.6;">欢迎使用 <strong>墨飞小说创造</strong>！您的账号已成功注册，现在可以开始体验 AI 辅助创作功能。</p>
                  <div style="background: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
                    <h3 style="margin-top: 0; color: #1f2937;">快速开始：</h3>
                    <ul style="margin: 0; padding-left: 20px; color: #4b5563;">
                      <li>创建您的第一个小说项目</li>
                      <li>使用 AI 生成大纲和章节</li>
                      <li>探索知识库功能</li>
                    </ul>
                  </div>
                  <p style="margin: 24px 0 0; color: #6b7280; font-size: 15px;">祝您创作愉快！</p>
                </td>
              </tr>
              <tr>
                <td style="padding: 24px 40px; background: #f9fafb; border-radius: 0 0 16px 16px; border-top: 1px solid #e5e7eb;">
                  <p style="margin: 0 0 8px; color: #6b7280; font-size: 12px; text-align: center;">墨飞小说创造 - AI 赋能创作</p>
                  <p style="margin: 0; color: #9ca3af; font-size: 11px; text-align: center;">此邮件由系统自动发送，请勿直接回复</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `

  try {
    const { error } = await resend.emails.send({
      from,
      to: email,
      subject,
      html,
    })

    if (error) {
      console.error(`[Email] 欢迎邮件发送失败: ${email}`, error.message)
      throw error
    }

    console.log(`[Email] 欢迎邮件已发送: ${email}`)
  } catch (error: any) {
    console.error(`[Email] 欢迎邮件发送异常: ${email}`, error.message)
    throw error
  }
}