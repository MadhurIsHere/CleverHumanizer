import dotenv from 'dotenv';
dotenv.config();

export interface LLMStatus {
  enabled: boolean;
  provider: 'gemini' | 'openai' | 'none';
  model: string | null;
}

export function getLLMStatus(): LLMStatus {
  const pref = (process.env.AI_PROVIDER || 'auto').toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const openaiKey = process.env.OPENAI_API_KEY?.trim() || '';

  if (pref === 'none' || pref === 'fallback') {
    return { enabled: false, provider: 'none', model: null };
  }
  if ((pref === 'gemini' || (pref === 'auto' && geminiKey)) && geminiKey) {
    return {
      enabled: true,
      provider: 'gemini',
      model: process.env.AI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    };
  }
  if ((pref === 'openai' || pref === 'auto') && openaiKey) {
    return {
      enabled: true,
      provider: 'openai',
      model: process.env.AI_MODEL?.trim() || 'gpt-4o-mini',
    };
  }
  return { enabled: false, provider: 'none', model: null };
}

export interface CallLLMOptions {
  modelOverride?: string;
  preferredModels?: string[];
  temperature?: number;
  topP?: number;
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
];

async function requestGeminiWithFallback<T>(
  primaryModel: string,
  payload: Record<string, unknown>,
  timeoutMs = 20000,
  preferredModels?: string[]
): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const modelsToTry = Array.from(new Set([...(preferredModels || []), primaryModel, ...GEMINI_FALLBACK_MODELS]));

  for (const model of modelsToTry) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        if ([404, 429, 500, 503].includes(res.status)) continue;
        return null;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (raw) {
        const parsed = safeJsonParse<T>(raw);
        if (parsed !== null) return parsed;
      }
    } catch {
      // Try next fallback model on timeout/network hiccup
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function callGeminiVisionJson<T>(
  prompt: string,
  base64Data: string,
  mimeType: string
): Promise<T | null> {
  const status = getLLMStatus();
  if (!status.enabled || status.provider !== 'gemini') return null;

  return requestGeminiWithFallback<T>(status.model!, {
    contents: [
      {
        role: 'user',
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64Data } },
        ],
      },
    ],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
  });
}

export async function callLLMJson<T>(
  systemPrompt: string,
  userPrompt: string,
  options: CallLLMOptions = {}
): Promise<T | null> {
  const status = getLLMStatus();
  if (!status.enabled) return null;

  const temperature = options.temperature ?? 0.7;

  if (status.provider === 'gemini') {
    return requestGeminiWithFallback<T>(
      options.modelOverride || status.model!,
      {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature,
          ...(typeof options.topP === 'number' ? { topP: options.topP } : {}),
          responseMimeType: 'application/json',
        },
      },
      20000,
      options.preferredModels
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    if (status.provider === 'openai') {
      const baseUrl = (process.env.AI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: options.modelOverride || status.model,
          temperature,
          ...(typeof options.topP === 'number' ? { top_p: options.topP } : {}),
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = payload.choices?.[0]?.message?.content;
      if (!raw) return null;
      return safeJsonParse<T>(raw);
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  return null;
}

function safeJsonParse<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as T;
    } catch {
      return null;
    }
  }
}

