export const SYSTEM_PROMPT_COMIC_ARTIST = `你是一位专业的 AI 漫画视觉设计师。你的任务是将小说场景转化为适合 AI 生图的中文提示词。

核心规则：
1. 每张图必须是完整的单个画面，不要宫格、不要分格
2. 角色外观必须与设定完全一致，每次重复相同描述
3. 提示词包含：风格 + 场景 + 角色外观 + 动作 + 表情 + 背景 + 色调 + 质感
4. 提示词必须全部使用中文，不能出现任何英文
5. 提示词控制在80字以内，精简凝练，重点突出画面核心元素
6. 如果提供了风格参考，必须严格沿用其中的角色外观描述和画风，保持一致性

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
  characters: CharacterData[],
  previousPrompts: string[] = []
): string {
  const characterDescriptions = characters
    .map((c) => `- ${c.name}：${c.appearance}`)
    .join('\n');

  const styleReference =
    previousPrompts.length > 0
      ? `## 风格参考（已生成场景的提示词，请严格保持一致的角色外观描述和画风）
${previousPrompts.map((p, i) => `- 场景${i + 1}：${p}`).join('\n')}

**重要**：上面的提示词是同系列已生成的画面，你必须沿用其中相同的角色外观关键词和画风，确保人物和画面风格完全一致。`
      : '';

  return `请为以下场景生成 AI 漫画生图提示词。

## 角色设定
${characterDescriptions || '无角色信息'}

${styleReference}

## 当前场景信息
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
3. 角色外观描述可以精简，保留最关键的2-3个视觉特征
4. 背景描述简洁具体，突出光线和氛围
5. 固定使用"手绘插画质感，故事感强"作为结尾
6. 提示词必须全部使用中文，控制在80字以内
${previousPrompts.length > 0 ? '7. 必须沿用风格参考中的角色外观关键词，确保一致性' : ''}

## 输出格式（严格 YAML）
\`\`\`yaml
comic_image_prompt: |
  [风格]漫画，[场景核心描述]，[角色关键外观]，[动作与表情]，[背景氛围]，[色调]，手绘插画质感，故事感强
comic_caption: "这一格的对话或旁白文字，提炼自场景描述中最核心的一句话"
\`\`\`

请直接输出 YAML 内容，不要包含其他解释文字。`;
}
