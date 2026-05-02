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
