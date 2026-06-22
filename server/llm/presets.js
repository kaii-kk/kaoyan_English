// 内置 LLM Provider 预设（均为 OpenAI 兼容格式）
export const LLM_PRESETS = {
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: [
      'deepseek-chat',           // DeepSeek V3 (latest stable, default chat)
      'deepseek-reasoner',       // DeepSeek R1 (reasoning model)
      'deepseek-v4-pro',         // DeepSeek V4 Pro (latest flagship)
      'deepseek-v4-flash',       // DeepSeek V4 Flash (fast inference)
      'deepseek-V3.2-Exp',       // V3.2 experimental
      'deepseek-V3.1',           // V3.1 stable
    ],
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo', 'o1', 'o1-mini', 'o3-mini'],
  },
  moonshot: {
    name: 'Moonshot (月之暗面)',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: [
      'moonshot-v1-8k',
      'moonshot-v1-32k',
      'moonshot-v1-128k',
      'moonshot-v1-auto',
      'kimi-k2-0711-preview',
      'moonshot-v1-8k-vision-preview',
    ],
  },
  zhipu: {
    name: '智谱 AI',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4-flash', 'glm-4-flash-250414', 'glm-4-air', 'glm-4-airx', 'glm-4-long', 'glm-4-plus', 'glm-4-0520', 'glm-4', 'glm-3-turbo'],
  },
  qwen: {
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-turbo', 'qwen-plus', 'qwen-max', 'qwen-long', 'qwen2.5-72b-instruct', 'qwen2.5-32b-instruct', 'qwen2.5-14b-instruct', 'qwen2.5-7b-instruct'],
  },
  hunyuan: {
    name: '腾讯混元',
    baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
    models: ['hunyuan-lite', 'hunyuan-standard', 'hunyuan-pro', 'hunyuan-turbo', 'hunyuan-turbos', 'hunyuan-coder-v1'],
  },
  minimax: {
    name: 'MiniMax',
    baseUrl: 'https://api.minimax.chat/v1',
    models: ['abab6.5s-chat', 'abab6.5t-chat', 'abab6.5g-chat', 'abab5.5s-chat', 'abab5.5-chat'],
  },
  baichuan: {
    name: '百川智能',
    baseUrl: 'https://api.baichuan-ai.com/v1',
    models: ['Baichuan4', 'Baichuan3-Turbo', 'Baichuan3-Turbo-128k', 'Baichuan2-Turbo', 'Baichuan2-Turbo-192k'],
  },
  custom: {
    name: '自定义',
    baseUrl: '',
    models: [],
  },
};
