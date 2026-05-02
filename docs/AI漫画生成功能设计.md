# AI 漫画生成功能 - 设计文档

> 文档版本：v1.0
> 创建日期：2026-05-02
> 状态：设计中

---

## 一、功能概述

### 1.1 功能定位

在现有剧本系统的基础上，新增**AI 漫画生成**能力。用户在完成剧本的角色提取和场景分析后，可以一键将每个场景生成一幅漫画画面，最终组装成可翻页阅读的 HTML 漫画。

### 1.2 核心价值

| 价值点 | 说明 |
|--------|------|
| **从文字到画面** | 用户已有的小说/剧本可以直接转化为可视化漫画 |
| **角色一致性** | 复用已提取的角色外观数据，确保多张画面中角色形象统一 |
| **低成本** | 使用百度 AIGC 免费生图接口，无 API Key 开销 |
| **可阅读成品** | 生成的图片自动组装为可翻页、可下载的漫画阅读器 |

### 1.3 与现有系统的关系

```
┌──────────────────────────────────────────────────────────────────┐
│                       AI 小说创作能手                              │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌──────────┐    ┌──────────────────────────────────┐           │
│  │  小说系统  │───→│          剧本系统（已有）           │           │
│  │          │导入 │                                  │           │
│  │ 项目管理  │    │  ScriptProject ─ 项目管理         │           │
│  │ 章节编辑  │    │  ScriptSource  ─ 原始素材         │           │
│  │ AI生成    │    │  ScriptCharacter ─ 角色提取 ✓     │           │
│  └──────────┘    │  ScriptScene ─ 场景拆分 ✓         │           │
│                  │  ScriptShot ─ 镜头生成 ✓          │           │
│                  │                                  │           │
│                  │  ─────────── 新增部分 ──────────  │           │
│                  │  漫画 prompt 生成（新 prompt 模板） │           │
│                  │  百度 AIGC 生图（已有 image 工具）  │           │
│                  │  HTML 漫画阅读器（新增组件）        │           │
│                  └──────────────────────────────────┘           │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘

数据流：
小说 → 角色提取 + 场景拆分 → [漫画 prompt 生成] → [百度生图] → [漫画阅读器]
         （已有，复用）           （新增）           （已有）      （新增）
```

---

## 二、设计决策

### 2.1 为什么从剧本系统发起，不从小说直接发起？

| 维度 | 从小说直接发起 | 从剧本系统发起（选用） |
|------|--------------|---------------------|
| 角色数据 | 每次都要重新提取，无法复用 | 已有结构化的 ScriptCharacter.appearance |
| 场景划分 | 每次都要重新分析 | 已有 ScriptScene，带地点/时间/氛围/天气 |
| 数据管理 | 无持久化，生成完就没了 | 所有数据存数据库，可反复修改和重新生成 |
| 会员体系 | 需要新建 | 复用剧本系统的会员额度和计费 |
| 用户心智 | 多了一个独立功能入口 | 用户在同一个项目里顺延操作 |

### 2.2 为什么"每场景一幅画"而不是"每镜头一幅画"？

| 方案 | 说明 | 问题 |
|------|------|------|
| 每镜头一幅画 | 一个场景 3-8 个镜头，10 个场景 = 30-80 张图 | 数量太多，成本高，阅读体验差，故事节奏拖沓 |
| **每场景一幅画** | 10 个场景 = 10 张图，核心叙事节点 | 数量适中，节奏紧凑，阅读体验好 |

**漫画的本质是一页一个叙事节点**，不是影视的每秒 24 帧。用户测试也证实：直接给小说章节生图，每章/每场景一幅的效果就是最好的。

### 2.3 生图 prompt 的设计策略

现有系统的 `ScriptShot.imagePrompt` 是影视分镜的"视觉参考"：
```
"中景，办公室内，小王低头不语，领导站在身后"
```

这不是给 AI 生图模型看的。我们需要用新的 prompt 模板将其转化为：

```
一张温暖治愈风漫画，画面是现代办公室场景，
一个25岁中国男性，圆脸，黑色短发，戴黑框眼镜，
穿深蓝色西装外套+白色T恤，
低着头眉头紧锁，表情委屈沮丧，双手紧握文件，
旁边站着35岁秃顶男性领导，手指戳着屏幕，表情凶狠严厉，
开放式办公室，白领工位，落地窗，自然光，
暖黄+冷蓝混合色调，手绘插画质感，故事感强
```

核心公式：
```
[风格] + [完整场景描述] + [角色完整外观+动作+表情] + [背景细节] + [色调] + [质感]
```

---

## 三、数据模型

### 3.1 Schema 变更

在 `ScriptScene` 模型上新增 4 个字段：

```prisma
model ScriptScene {
  // ... 现有字段 ...
  visualPrompt        String?   @db.Text  // 已有：环境视觉描述

  // ===== 新增：漫画生成相关 =====
  comicImagePrompt    String?   @db.Text  // AI 生成的漫画生图 prompt
  comicImagePath      String?             // 本地存储路径（相对路径）
  comicCaption        String?   @db.Text  // 漫画对话/旁白文字
  comicStatus         String?   @default("pending")  // pending, generating, completed, failed
}
```

在 `ScriptProject` 模型上新增 2 个字段：

```prisma
model ScriptProject {
  // ... 现有字段 ...

  // ===== 新增：漫画相关 =====
  comicCoverPath      String?             // 漫画封面图本地路径
  comicStatus         String?   @default("none")  // none, generating, completed
}
```

**设计理由：**
- 不创建新表，直接在 ScriptScene 上加字段。漫画面板和场景是 1:1 关系，无需独立模型
- comicImagePrompt 单独存储，和已有的 visualPrompt 分开。visualPrompt 是场景描述，comicImagePrompt 是生图专用的完整 prompt
- comicCaption 用于在阅读器中叠加对话/旁白文字
- 使用 comicImagePath 而非 URL，因为图片会下载保存到本地，按项目/章节组织

### 3.2 文件存储方案

#### 目录结构

按「项目 → 章节 → 场景」三级目录组织：

```
data/
└── comic/
    └── {项目标题}/                        # ScriptProject.title
        ├── cover.jpg                      # 项目封面（取第1场景图片）
        ├── {章节标题}/                    # ScriptSource.chapterTitle
        │   ├── scene_001.jpg              # 该章节下的第1个场景
        │   ├── scene_002.jpg              # 该章节下的第2个场景
        │   └── ...
        ├── {另一章节标题}/
        │   ├── scene_001.jpg
        │   └── ...
        └── standalone/                    # 无章节归属的场景（从零创作等）
            ├── scene_001.jpg
            └── ...
```

示例：
```
data/comic/职场逆袭/第1章 初入职场/scene_001.jpg
data/comic/职场逆袭/第1章 初入职场/scene_002.jpg
data/comic/职场逆袭/第2章 风波骤起/scene_001.jpg
data/comic/职场逆袭/第2章 风波骤起/scene_002.jpg
```

#### 数据关系链

```
ScriptScene.sourceId → ScriptSource.id → ScriptSource.chapterTitle（章节名）
                                           ScriptSource.sourceChapterId（可追溯到小说章节）
```

场景到章节的归属通过 `ScriptScene.sourceId → ScriptSource.chapterTitle` 获得。
没有 sourceId 的场景（从零创作）归入 `standalone/` 目录。

#### 存储流程

```
百度 AIGC 返回临时 URL
        │
        ▼
下载图片到本地
  - 路径：data/comic/{项目标题}/{章节标题}/scene_{序号}.jpg
  - 文件名：scene_001.jpg, scene_002.jpg ...
        │
        ▼
写入数据库
  - comicImagePath = "comic/职场逆袭/第1章 初入职场/scene_001.jpg"（相对路径）
        │
        ▼
通过 API 路由提供访问
  - GET /api/files/comic/{相对路径} → 返回图片文件
```

#### 图片访问路由

新增文件服务 API，用于安全地提供图片访问：

```
GET /api/files/comic/{projectTitle}/{chapterTitle}/{filename}

示例：GET /api/files/comic/职场逆袭/第1章 初入职场/scene_001.jpg
```

该路由负责：
- 路径安全校验（防止目录遍历攻击）
- 设置正确的 Content-Type
- 浏览器缓存头（Cache-Control）

#### 目录名安全处理

项目标题和章节标题可能包含特殊字符，需要安全化处理：

```typescript
function sanitizeDirName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]/g, '_')   // Windows 非法字符替换
    .replace(/\s+/g, '_')             // 空格替换为下划线
    .replace(/_{2,}/g, '_')           // 多个下划线合并
    .slice(0, 100)                    // 限制长度
}
```

#### 配置

存储根目录通过环境变量配置，方便 Docker 部署时挂载卷：

```
# .env.local
COMIC_STORAGE_PATH=./data    # 默认值，生产环境可改为 /app/data
```

---

## 四、核心流程

### 4.1 漫画生成主流程

```
用户在剧本项目页面点击"生成漫画"
        │
        ▼
前置检查：场景是否存在？角色是否已提取？
        │
        ▼
Step 1: 为每个场景生成漫画 prompt
        │  输入：ScriptScene（地点/氛围/天气/光线/描述）
        │       + ScriptSource（chapterTitle 章节标题）
        │       + ScriptCharacter（角色外观）
        │  输出：comicImagePrompt（完整生图 prompt）
        │       + comicCaption（对话/旁白）
        │  使用：DeepSeek + 新的漫画 prompt 模板
        │
        ▼
Step 2: 逐场景调用百度生图 + 下载保存
        │  输入：comicImagePrompt
        │  输出：百度返回临时 URL
        │       → 下载到本地 data/comic/{项目}/{章节}/scene_{n}.jpg
        │       → 数据库记录 comicImagePath（相对路径）
        │  使用：已有的 baiduImageGenerator + 新增的文件存储工具
        │  策略：串行调用，避免限流
        │
        ▼
Step 3: 组装漫画阅读器
        │  输入：所有场景的 comicImagePath + comicCaption
        │  输出：可翻页 HTML 漫画页面
        │  使用：新增的 ComicReader 组件
        │  图片通过 /api/files/comic/{path} 加载
        │
        ▼
完成，用户可在线阅读或打包下载
```

### 4.2 前置条件

用户必须先完成以下步骤（这些是现有系统已有的）：

1. **创建剧本项目** — 从小说导入或外部来源
2. **分析角色** — 提取 ScriptCharacter（含 appearance）
3. **拆分场景** — 生成 ScriptScene（含地点/时间/氛围）

漫画生成在场景拆分完成后才可用。

### 4.3 AI Prompt 设计

#### 漫画 Prompt 生成（DeepSeek）

输入给 DeepSeek 的 prompt 模板：

```
你是一位专业的 AI 漫画视觉设计师。你的任务是将小说场景转化为适合 AI 生图的提示词。

## 核心规则
1. 每张图必须是完整的单个画面，不要宫格、不要分格
2. 角色外观必须与设定完全一致，不能有偏差
3. 提示词必须包含：风格 + 完整场景 + 角色外观 + 动作 + 表情 + 背景 + 色调 + 质感

## 角色设定
{角色1名字}：{appearance 的完整内容}
{角色2名字}：{appearance 的完整内容}

## 场景信息
- 地点：{location}
- 时间：{timeOfDay}
- 氛围：{mood}
- 天气：{weather}
- 光线：{lighting}
- 场景描述：{description}

## 输出格式（严格 YAML）
```yaml
comic_image_prompt: |
  一张{风格}漫画，画面是{完整场景描述}，
  {角色1完整外观}，{具体动作}，{表情}，
  {角色2完整外观}，{具体动作}，{表情}（如有），
  {背景细节}，{色调}，{质感}
comic_caption: "这一格的对话或旁白文字"
style: "温暖治愈风"  # 或其他风格
color_tone: "暖黄色调"  # 根据场景氛围自动选择
```

请根据场景氛围自动选择合适的风格和色调。
```

#### 色调自动映射

根据场景 mood 字段自动选择色调：

| mood | 色调 |
|------|------|
| 紧张/压抑/悲伤 | 冷蓝、灰蓝、暗绿 |
| 温馨/开心/浪漫 | 暖黄、淡粉、浅橙 |
| 悬疑/神秘 | 淡紫、深蓝、暗灰 |
| 热血/激昂 | 暖橙、金黄、红色调 |
| 释然/平静 | 金橙、琥珀、暖白 |

---

## 五、API 设计

### 5.1 漫画生成

```
POST /api/scripts/[id]/comic/generate

请求体：
{
  "sceneIds": ["scene1", "scene2"],  // 可选，不传则生成全部场景
  "style": "温暖治愈风",             // 可选，默认自动选择
  "width": 768,                      // 可选，默认 768
  "height": 480                      // 可选，默认 480（16:10 适合阅读）
}

响应（SSE 流式）：
event: progress
data: {"sceneId": "scene1", "sceneNumber": 1, "status": "prompting"}

event: progress
data: {"sceneId": "scene1", "sceneNumber": 1, "status": "generating"}

event: progress
data: {"sceneId": "scene1", "sceneNumber": 1, "status": "completed", "imagePath": "comic/职场逆袭/第1章/scene_001.jpg"}

event: progress
data: {"sceneId": "scene2", "sceneNumber": 2, "status": "prompting"}

...

event: done
data: {"total": 10, "completed": 10, "failed": 0}
```

### 5.2 单场景重新生成

```
POST /api/scripts/[id]/comic/regenerate

请求体：
{
  "sceneId": "scene1",
  "customPrompt": "..."  // 可选，用户自定义 prompt 覆盖
}

响应：
{
  "success": true,
  "imagePath": "comic/职场逆袭/第1章/scene_001.jpg",
  "imagePrompt": "完整的生图 prompt"
}
```

### 5.3 获取漫画数据

```
GET /api/scripts/[id]/comic

响应：
{
  "projectId": "xxx",
  "title": "职场逆袭",
  "comicStatus": "completed",
  "totalScenes": 10,
  "completedScenes": 10,
  "panels": [
    {
      "sceneId": "scene1",
      "sceneNumber": 1,
      "title": "被骂",
      "imageUrl": "/api/files/comic/职场逆袭/第1章/scene_001.jpg",
      "caption": "领导：这季度数据就这？",
      "imagePrompt": "一张温暖治愈风漫画...",
      "status": "completed"
    },
    ...
  ]
}
```

---

## 六、UI 设计

### 6.1 入口位置

在**剧本项目详情页**（`/scripts/[id]`）的概览 Tab 中，"导出"按钮旁边新增"生成漫画"按钮。

前置条件判断：
- 场景数 > 0 时按钮可用
- 角色未提取时提示"请先完成角色分析"

### 6.2 漫画阅读器页面

新增路由：`/scripts/[id]/comic`

布局：
```
┌──────────────────────────────────────────────┐
│  ← 返回    职场逆袭 - AI漫画    [打包下载]    │
├──────────────────────────────────────────────┤
│                                              │
│          ┌────────────────────┐              │
│          │                    │              │
│          │   漫画画面          │              │
│          │  (comicImageUrl)   │              │
│          │                    │              │
│          │  ┌──────────────┐  │              │
│          │  │ 对话/旁白     │  │              │
│          │  │ (comicCaption)│  │              │
│          │  └──────────────┘  │              │
│          └────────────────────┘              │
│                                              │
│              1 / 10                          │
│          ◀ 上一页    下一页 ▶                 │
│                                              │
│              ████░░░░░░  (进度条)             │
│                                              │
│    ← 键盘左右键翻页 →                        │
└──────────────────────────────────────────────┘
```

功能：
- 左右键 / 按钮翻页
- 底部进度条
- 右上角一键打包下载 ZIP（所有图片 + HTML）
- 对话/旁白叠加在图片底部（半透明背景）

### 6.3 生成进度页面

点击"生成漫画"后，跳转到漫画阅读器页面，顶部显示进度条：

```
┌──────────────────────────────────────────┐
│ 正在生成漫画... 3/10                      │
│ ████████░░░░░░░░░░░░ 30%                 │
│                                          │
│ ✓ 第1场景 - 被骂         已完成          │
│ ✓ 第2场景 - 被罚加班      已完成          │
│ ✓ 第3场景 - 深夜加班      已完成          │
│ ◉ 第4场景 - 发现真相      正在生图...     │
│ ○ 第5场景 - 举报          等待中          │
│ ...                                      │
└──────────────────────────────────────────┘
```

生成完成后自动切换到漫画阅读模式。

---

## 七、技术实现要点

### 7.1 新增文件清单

```
src/
├── lib/
│   ├── image/                          # 已有：百度生图工具
│   ├── script/
│   │   ├── prompts.ts                  # 修改：新增漫画 prompt 生成函数
│   │   └── comic-prompts.ts            # 新增：漫画专用 prompt 模板
│   └── storage/
│       ├── comic-storage.ts            # 新增：漫画图片文件存储（下载+目录管理）
│       └── file-server.ts              # 新增：文件安全访问工具
├── app/
│   ├── api/
│   │   ├── files/comic/[...path]/route.ts  # 新增：图片文件访问路由
│   │   └── scripts/[id]/comic/
│   │       ├── generate/route.ts       # 新增：漫画生成（SSE）
│   │       ├── regenerate/route.ts     # 新增：单场景重新生成
│   │       └── route.ts                # 新增：获取漫画数据
│   └── scripts/[id]/comic/
│       └── page.tsx                    # 新增：漫画阅读器页面
└── components/
    └── comic-reader.tsx                # 新增：漫画阅读器组件
```

### 7.2 关键实现细节

**漫画 Prompt 生成策略：**

```
Scene 数据                    Character 数据
┌─────────────────┐          ┌──────────────────┐
│ location: 办公室 │          │ name: 小王        │
│ mood: 压抑       │          │ appearance: {     │
│ timeOfDay: 白天  │          │   visualPrompt:   │
│ description: ... │          │   "25岁男性,圆脸" │
└────────┬────────┘          │ }                │
         │                    └────────┬─────────┘
         └──────────┬──────────────────┘
                    ▼
          DeepSeek 漫画 prompt 模板
                    │
                    ▼
          comicImagePrompt:
          "一张{风格}漫画，画面是{场景}，
           {角色完整外观}，{动作}，{表情}，
           {背景}，{色调}，{质感}"
                    │
                    ▼
          百度 AIGC 生图（返回临时 URL）
                    │
                    ▼
          下载图片到本地
          data/comic/职场逆袭/第1章/scene_001.jpg
                    │
                    ▼
          comicImagePath: "comic/职场逆袭/第1章/scene_001.jpg"
          通过 /api/files/comic/{path} 访问
```

**SSE 流式响应：**
- 逐场景处理，每完成一个场景发送一个 progress 事件
- 前端实时更新进度条和状态列表
- 任一场景失败不阻塞后续场景，最终汇总报告

**错误处理：**
- 单场景生图失败：标记 comicStatus = "failed"，继续下一个
- DeepSeek prompt 生成失败：重试 1 次，仍失败则跳过
- 全部场景失败：提示用户检查网络或稍后重试

### 7.3 成本控制

| 操作 | 调用 | 单次成本 |
|------|------|---------|
| 漫画 prompt 生成 | DeepSeek API | ~0.002 元/场景 |
| 漫画生图 | 百度 AIGC | 免费 |
| 10 场景完整漫画 | 10 次 DeepSeek + 10 次百度 | ~0.02 元 |

百度生图免费，成本主要在 DeepSeek 的 prompt 生成。远低于剧本分镜生成（每个场景还要生成 3-8 个镜头）。

---

## 八、后续扩展

以下功能不在本期实现范围，但设计时预留了扩展空间：

| 扩展方向 | 说明 | 当前预留 |
|---------|------|---------|
| 多种生图引擎 | 切换 DALL-E / Stable Diffusion | image 工具已有引擎分发逻辑 |
| 用户自定义风格 | 选择漫画风格（水彩/扁平/写实） | style 参数已预留 |
| 自定义 prompt 编辑 | 用户修改 comicImagePrompt 后重新生图 | regenerate 接口支持 customPrompt |
| 漫画模板 | 不同布局（有对话气泡 / 纯图 + 底部旁白） | ComicReader 组件可扩展 |
| 批量小说转漫画 | 从小说列表一键批量生成 | API 已支持按场景 ID 选择性生成 |

---

## 九、开发任务拆分

| 序号 | 任务 | 依赖 | 预估 |
|------|------|------|------|
| 1 | Prisma Schema 变更 + 迁移 | 无 | 0.5h |
| 2 | 漫画图片文件存储工具（comic-storage.ts） | 无 | 1h |
| 3 | 图片文件访问路由（/api/files/comic/[...path]） | 2 | 0.5h |
| 4 | 漫画 prompt 模板（comic-prompts.ts） | 无 | 1h |
| 5 | 漫画生成 API（SSE 流式，含下载保存） | 1, 2, 4 | 2.5h |
| 6 | 单场景重新生成 API | 1, 2, 4 | 0.5h |
| 7 | 获取漫画数据 API | 1 | 0.5h |
| 8 | ComicReader 组件 | 无 | 1.5h |
| 9 | 漫画阅读器页面 | 3, 7, 8 | 1h |
| 10 | 项目详情页添加"生成漫画"入口 | 5 | 0.5h |
| 11 | 端到端测试 | 全部 | 1h |

**总预估：~10.5 小时**
