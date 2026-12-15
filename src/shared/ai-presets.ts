import type { InspirationTagSelection } from './types'

export interface ArtTagOption {
  id: string
  label: string
  hint: string
  promptEn: string
}

export interface ProviderPreset {
  id: string
  name: string
  description: string
  textBaseUrl: string
  textModel: string
  visionBaseUrl: string
  visionModel: string
  imageBaseUrl: string
  imageModel: string
  imageMode: 'images_api' | 'chat_completions'
}

export const AI_PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow（国内直连推荐）',
    description: '国内网络直连稳定，按量极便宜，一站覆盖 Qwen 文本/视觉与 FLUX 生图',
    textBaseUrl: 'https://api.siliconflow.cn/v1',
    textModel: 'Qwen/Qwen2.5-72B-Instruct',
    visionBaseUrl: 'https://api.siliconflow.cn/v1',
    visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    imageBaseUrl: 'https://api.siliconflow.cn/v1',
    imageModel: 'black-forest-labs/FLUX.1-schnell',
    imageMode: 'images_api'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter / 通用中转站',
    description: '支持 Gemini / Claude / GPT-4o 视觉审图与多模型切换',
    textBaseUrl: 'https://openrouter.ai/api/v1',
    textModel: 'google/gemini-2.5-flash',
    visionBaseUrl: 'https://openrouter.ai/api/v1',
    visionModel: 'google/gemini-2.5-flash',
    imageBaseUrl: 'https://openrouter.ai/api/v1',
    imageModel: 'google/gemini-2.5-flash-image-preview',
    imageMode: 'chat_completions'
  },
  {
    id: 'openai-compat',
    name: '标准 OpenAI 兼容接口 / 自选中转',
    description: '适用于 OneAPI / NewAPI 等自建或第三方中转站',
    textBaseUrl: 'https://api.openai.com/v1',
    textModel: 'gpt-4o-mini',
    visionBaseUrl: 'https://api.openai.com/v1',
    visionModel: 'gpt-4o',
    imageBaseUrl: 'https://api.openai.com/v1',
    imageModel: 'gpt-image-1',
    imageMode: 'images_api'
  },
  {
    id: 'dashscope',
    name: '阿里云百炼（通义兼容模式）',
    description: '国内大厂直连，支持通义千问文本与 VL 多模态',
    textBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    textModel: 'qwen-plus',
    visionBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    visionModel: 'qwen-vl-max',
    imageBaseUrl: 'https://api.siliconflow.cn/v1',
    imageModel: 'black-forest-labs/FLUX.1-schnell',
    imageMode: 'images_api'
  }
]

export const STYLE_TAGS: ArtTagOption[] = [
  { id: 'cel-anime', label: '日系平涂赛璐璐', hint: '干净二分明暗与清透线稿感', promptEn: 'clean Japanese anime cel shading illustration, crisp shapes, clear shadow edges' },
  { id: 'semi-impasto', label: '韩系半厚涂', hint: '柔和体积感与精致五官过渡', promptEn: 'soft semi-realistic Korean painterly illustration, luminous brushwork, delicate volume' },
  { id: 'watercolor', label: '通透水彩手绘', hint: '纸纹渗色、边缘透气留白', promptEn: 'airy translucent watercolor illustration on cotton paper, soft bleeding edges, painterly washes' },
  { id: 'guofeng', label: '新中式国风', hint: '雅致工笔线条与东方留白意境', promptEn: 'modern Chinese gongbi and ink-wash inspired illustration, poetic negative space, refined silk drapery' },
  { id: 'storybook', label: '温柔绘本风', hint: '彩铅/蜡笔肌理、治愈故事感', promptEn: 'warm storybook gouache and colored pencil texture illustration, whimsical gentle mood' },
  { id: 'retro-film', label: '复古胶片插画', hint: '昭和/港风暖调光影层次', promptEn: 'nostalgic retro film aesthetic anime illustration, gentle halation, cinematic framing' },
  { id: 'chibi', label: '软萌 Q 版', hint: '圆润剪影、高识别度萌系比例', promptEn: 'adorable chibi character illustration, rounded silhouette, charming proportions' }
]

export const COMPOSITION_TAGS: ArtTagOption[] = [
  { id: 'bust-avatar', label: '胸像 / 头像特写', hint: '聚焦脸部神态与肩颈关系', promptEn: 'expressive head-and-shoulders portrait composition, focal point on eyes and gesture' },
  { id: 'half-body', label: '半身互动构图', hint: '带手部动作与服饰褶皱层次', promptEn: 'graceful half-body composition with expressive hand gesture and layered clothing folds' },
  { id: 'full-body', label: '全身立绘动态', hint: '强调重心、剪影与衣摆走势', promptEn: 'full-body character design pose with clear dynamic silhouette and flowing drapery' },
  { id: 'high-angle', label: '微俯视视角', hint: '透视纵深与可爱/故事氛围', promptEn: 'gentle high-angle perspective looking slightly downward, sense of depth and intimacy' },
  { id: 'low-angle', label: '微仰视张力', hint: '突出气场、背景天空与长腿比例', promptEn: 'dramatic slight low-angle upward perspective, strong silhouette against atmospheric sky' },
  { id: 'diagonal', label: '对角线动势', hint: '视觉引导强烈、画面灵动不呆板', promptEn: 'dynamic diagonal composition with sweeping visual flow and floating elements' },
  { id: 'negative-space', label: '大面积留白氛围', hint: '主体小而精致、情绪空间充沛', promptEn: 'poetic wide composition with generous calm negative space and delicate storytelling props' }
]

export const LIGHTING_TAGS: ArtTagOption[] = [
  { id: 'rim-backlight', label: '柔和逆光发丝光', hint: '边缘金边通透感、主体明暗反差', promptEn: 'soft glowing backlight with luminous rim light along hair and shoulders, translucent edge glow' },
  { id: 'window-tyndall', label: '窗边暖阳丁达尔', hint: '室内光斑切割、浮尘温暖氛围', promptEn: 'warm afternoon sunlight streaming through a window, dappled light beams and soft cast shadows' },
  { id: 'rembrandt', label: '戏剧侧光 / 伦勃朗', hint: '强体积立体感与清晰明暗交界线', promptEn: 'sculptural side key lighting with clear core shadow and soft bounce fill light' },
  { id: 'golden-hour', label: '黄昏金橙漫射', hint: '夕阳暖光与冷紫暗部互补', promptEn: 'golden hour sunset glow with warm amber highlights and cool lavender shadow bounce' },
  { id: 'moonlight', label: '清冷月色夜光', hint: '青蓝夜色搭配局部暖色小光源', promptEn: 'serene cool blue moonlight with a subtle warm lantern accent light, calm nocturnal mood' },
  { id: 'overcast-soft', label: '通透阴天柔光', hint: '极低对比度、颜色干净显气质', promptEn: 'diffused overcast daylight, soft ambient occlusion, clean readable colors without harsh shadows' }
]

export const COLOR_TONE_TAGS: ArtTagOption[] = [
  { id: 'morandi', label: '低饱和莫兰迪', hint: '灰调高级感、温柔耐看', promptEn: 'muted Morandi desaturated earth and sage color palette, refined tonal harmony' },
  { id: 'pastel', label: '清透马卡龙粉蓝', hint: '轻盈少女感、高明度低浊度', promptEn: 'airy pastel sakura pink, cream, and sky blue palette, high value luminous harmony' },
  { id: 'warm-sepia', label: '复古暖棕奶油', hint: '书卷气与暖烘烘手账质感', promptEn: 'warm cream, terracotta, cocoa brown, and muted ochre vintage palette' },
  { id: 'crimson-noir', label: '高对比红黑张力', hint: '强主色冲击与冷酷聚焦', promptEn: 'striking charcoal black, ivory, and deep crimson accent color scheme, dramatic contrast' },
  { id: 'summer-cyan', label: '清透青蓝夏日', hint: '汽水感青绿与云朵白', promptEn: 'crisp summer cyan, cerulean sky, and sunlit white color palette, refreshing atmosphere' },
  { id: 'forest-sage', label: '森系治愈暖绿', hint: '植物嫩绿与阳光蜂蜜黄', promptEn: 'healing botanical sage green, warm honey gold, and soft parchment tones' }
]

export const ASPECT_RATIO_SIZES: Record<InspirationTagSelection['aspectRatio'], { label: string; size: string; width: number; height: number }> = {
  '1:1': { label: '1:1 头像方图', size: '1024x1024', width: 1024, height: 1024 },
  '3:4': { label: '3:4 小红书/半身', size: '768x1024', width: 768, height: 1024 },
  '9:16': { label: '9:16 全身立绘', size: '720x1280', width: 720, height: 1280 },
  '16:9': { label: '16:9 横版插画', size: '1280x720', width: 1280, height: 720 }
}

export function buildFallbackEnglishPrompt(zhDescription: string, tags: InspirationTagSelection): string {
  const style = STYLE_TAGS.find((t) => t.id === tags.style)?.promptEn ?? ''
  const comp = COMPOSITION_TAGS.find((t) => t.id === tags.composition)?.promptEn ?? ''
  const light = LIGHTING_TAGS.find((t) => t.id === tags.lighting)?.promptEn ?? ''
  const color = COLOR_TONE_TAGS.find((t) => t.id === tags.colorTone)?.promptEn ?? ''

  const parts = [
    'Visual moodboard reference study for an illustrator (composition, lighting, and color harmony reference only)',
    zhDescription.trim(),
    style,
    comp,
    light,
    color,
    'clear value grouping, balanced focal point, no text, no watermark'
  ].filter(Boolean)

  return parts.join(', ')
}
