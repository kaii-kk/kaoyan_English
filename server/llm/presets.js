// 内置 LLM Provider 预设（均为 OpenAI 兼容格式）
// 模型列表筛选：仅保留文本/多模态对话模型（剔除 image/video/audio/tts/embedding/moderation/rerank 等）
// 模型列表筛选：仅保留文本/多模态对话模型（剔除 image/video/audio/tts/embedding/moderation/rerank 等）
// 更新日期：2026-06
export const LLM_PRESETS = {
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: [
      'deepseek-chat',        // V3 latest stable (default chat)
      'deepseek-reasoner',    // R1 reasoning
      'deepseek-v4-flash',    // V4 Flash (fast)
      'deepseek-v4-pro',      // V4 Pro (flagship)
    ],
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: [
      'gpt-5.5', 'gpt-5.5-pro',
      'gpt-5.4', 'gpt-5.4-pro', 'gpt-5.4-mini', 'gpt-5.4-nano',
      'gpt-5.3-codex',
      'gpt-5.2', 'gpt-5.2-pro',
      'gpt-5.1', 'gpt-5', 'gpt-5-pro', 'gpt-5-mini', 'gpt-5-nano',
      'o3', 'o3-pro',
      'gpt-4.1', 'gpt-4.1-mini',
      'gpt-4o', 'gpt-4o-mini',
      'gpt-4-turbo', 'gpt-4',
      'gpt-3.5-turbo',
      'gpt-oss-120b', 'gpt-oss-20b',
    ],
  },
  moonshot: {
    name: 'Moonshot (Kimi)',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: [
      'kimi-k2.6',                 // latest stable
      'kimi-k2.5',
      'kimi-k2.7-code',            // code generation
      'kimi-k2.7-code-highspeed',
      'moonshot-v1-128k-vision-preview',
      'moonshot-v1-32k-vision-preview',
      'moonshot-v1-8k-vision-preview',
      'moonshot-v1-128k',
      'moonshot-v1-32k',
      'moonshot-v1-8k',
    ],
  },
  zhipu: {
    name: '智谱 AI (GLM)',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: [
      'GLM-5.2',                   // latest flagship
      'GLM-5.1',
      'GLM-5', 'GLM-5-Turbo',
      'GLM-4.7', 'GLM-4.7-FlashX', 'GLM-4.7-Flash',
      'GLM-4.6', 'GLM-4.6V', 'GLM-4.6V-Flash',
      'GLM-4.5-Air', 'GLM-4.5-AirX', 'GLM-4.5-Flash',
      'GLM-4-Long',
      'GLM-4-FlashX-250414', 'GLM-4-Flash-250414',
      'GLM-5V-Turbo',
      'GLM-4.1V-Thinking-FlashX', 'GLM-4.1V-Thinking-Flash',
      'GLM-4V-Flash',
    ],
  },
  qwen: {
    name: '通义千问 (Qwen)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: [
      'qwen3.7-max',
      'qwen3.7-plus',
      'qwen3.6-flash',
      'qwen3.5-omni-plus',
    ],
  },
  hunyuan: {
    name: '腾讯混元',
    baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
    models: [
      'hunyuan-hy3-preview',
      'hunyuan-turbos',
      'hunyuan-turbo',
      'hunyuan-t1',                // reasoning
      'hunyuan-pro',
      'hunyuan-standard',
      'hunyuan-lite',
    ],
  },
  minimax: {
    name: 'MiniMax',
    baseUrl: 'https://api.minimax.chat/v1',
    models: [
      'MiniMax-M3',
      'MiniMax-M2.7', 'MiniMax-M2.7-highspeed',
      'MiniMax-M2.5', 'MiniMax-M2.5-highspeed',
      'MiniMax-M2.1', 'MiniMax-M2.1-highspeed',
      'MiniMax-M2',
    ],
  },
  baichuan: {
    name: '百川智能',
    baseUrl: 'https://api.baichuan-ai.com/v1',
    models: [
      'Baichuan4-Turbo',
      'Baichuan4-Air',
      'Baichuan4',
      'Baichuan3-Turbo',
      'Baichuan3-Turbo-128k',
    ],
  },
  gemini: {
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
      'gemini-2.0-flash-exp',
      'gemini-1.5-flash',
      'gemini-1.5-flash-8b',
      'gemini-1.5-pro',
      'gemini-pro',
    ],
  },
  siliconflow: {
    name: '硅基流动 (SiliconFlow)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: [
      'Qwen/Qwen2.5-7B-Instruct',
      'Qwen/Qwen2.5-14B-Instruct',
      'Qwen/Qwen2.5-32B-Instruct',
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
      'THUDM/GLM-4-9B-Chat',
      '01-ai/Yi-1.5-9B-Chat',
    ],
  },
  groq: {
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'mixtral-8x7b-32768',
      'gemma2-9b-it',
    ],
  },
  together: {
    name: 'Together.ai',
    baseUrl: 'https://api.together.xyz/v1',
    models: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'meta-llama/Llama-3.1-8B-Instruct',
      'Qwen/Qwen2.5-72B-Instruct',
      'deepseek-ai/DeepSeek-V3',
      'mistralai/Mixtral-8x22B-Instruct',
      'google/gemini-2.0-flash-exp',
    ],
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [
      'google/gemini-2.0-flash',
      'google/gemini-2.5-flash',
      'anthropic/claude-3.5-sonnet',
      'anthropic/claude-3.5-haiku',
      'openai/gpt-4o-mini',
      'openai/gpt-4o',
      'meta-llama/llama-3.3-70b-instruct',
      'deepseek/deepseek-chat-v3',
      'mistralai/mixtral-8x7b',
    ],
  },
  ollama: {
    name: 'Ollama (本地)',
    baseUrl: 'http://localhost:11434/v1',
    models: [
      'llama3.3',
      'llama3.1',
      'qwen2.5',
      'deepseek-v3',
      'mistral',
      'codellama',
    ],
  },
  custom: {
    name: '自定义',
    baseUrl: '',
    models: [],
  },
};