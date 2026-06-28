import { config, hasLLM } from '../config.js';

async function openAIChat(messages) {
  const url = `${config.llm.baseUrl}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.model,
      messages,
      temperature: 0.4,
      stream: false,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`LLM 请求失败 ${res.status}: ${txt.slice(0, 300)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

function mockReply(prompt) {
  if (prompt.includes('题型判断')) {
    return [
      '【模拟解析 · 未配置 LLM 密钥】',
      '',
      '1. 题型判断：细节题',
      '2. 正确项依据：（配置 LLM 后生成）',
      '3. 干扰项分析：（配置 LLM 后生成）',
      '4. 解题思路：（配置 LLM 后生成）',
    ].join('\n');
  }
  if (prompt.includes('文章主旨')) {
    return [
      '【模拟解析 · 未配置 LLM 密钥】',
      '',
      '1. 文章主旨：（配置 LLM 后生成）',
      '2. 段落结构：……',
      '3. 核心词汇：……',
      '4. 长难句提示：……',
    ].join('\n');
  }
  if (prompt.includes('参考译文') || prompt.includes('长难句')) {
    return [
      '【模拟解析 · 未配置 LLM 密钥】',
      '',
      '1. 参考译文：（填入 LLM_API_KEY 后将由大模型生成真实解析）',
      '2. 句子主干：……',
      '3. 从句拆解：……',
      '4. 关键语法点：……',
    ].join('\n');
  }
  return '【模拟解析 · 未配置 LLM 密钥】填入 .env 的 LLM_API_KEY / LLM_BASE_URL / LLM_MODEL 后将生成真实内容。';
}

// messages: [{ role: 'system'|'user'|'assistant', content: string }, ...]
export async function chat(messages) {
  if (!hasLLM()) {
    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
    return mockReply(lastUserMsg?.content || '');
  }
  return openAIChat(messages);
}

export async function visionChat(messages) {
  if (!hasLLM()) {
    return mockReply('图片分析');
  }
  const url = `${config.llm.baseUrl}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.model,
      messages,
      temperature: 0.4,
      stream: false,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`LLM 请求失败 ${res.status}: ${txt.slice(0, 300)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}
