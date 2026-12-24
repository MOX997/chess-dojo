/**
 * Optional language-model coach. Everything here is off until the player adds a key in
 * Settings; the deterministic coach in offlineCoach.ts never depends on it.
 *
 * Requests go straight from the browser to the chosen provider. Keys stay on the device.
 */
import type { LlmProvider, Secrets, Settings } from '@/db/dojoDb';
import { profileStore } from '@/lib/settings';
import { plain } from './arabic';
import { MOTIF_AR, type Motif } from './motifs';

export type ActiveProvider = Exclude<LlmProvider, 'none'>;

export const PROVIDERS: Record<ActiveProvider, { name: string; keyField: keyof Secrets | null; keyHint: string; keyUrl: string }> = {
  gemini: { name: 'Google Gemini', keyField: 'geminiKey', keyHint: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey' },
  openai: { name: 'OpenAI', keyField: 'openaiKey', keyHint: 'sk-…', keyUrl: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Anthropic Claude', keyField: 'anthropicKey', keyHint: 'sk-ant-…', keyUrl: 'https://platform.claude.com/settings/keys' },
  ollama: { name: 'Ollama على جهازك', keyField: null, keyHint: '', keyUrl: 'https://ollama.com/download' },
};

/** The structured facts handed to the model. It comments on these; it does not calculate. */
export interface CoachRequest {
  fen: string;
  side: 'white' | 'black';
  played: string;
  best: string;
  bestLine: string[];
  replyLine: string[];
  evalBefore: string;
  evalAfter: string;
  motif: Motif | null;
  /** What the offline coach already said. */
  explanation: string;
  playerElo: number | null;
  isPlayer: boolean;
}

const keyFor = (provider: ActiveProvider, secrets: Secrets): string => {
  const field = PROVIDERS[provider].keyField;
  return field ? String(secrets[field] ?? '').trim() : '';
};

export function llmReady(settings: Settings): boolean {
  const provider = settings.llmProvider;
  if (provider === 'none') return false;
  return provider === 'ollama' || keyFor(provider, profileStore.get().secrets).length > 0;
}

const SYSTEM = [
  'أنت أستاذ دولي كبير تعلّم لاعبًا عربيًا. اكتب بالعربية الواضحة البسيطة.',
  'ستصلك حقائق محسوبة عن نقلة واحدة بصيغة JSON. اعتمد عليها وحدها ولا تخترع نقلات أو تقييمات غير موجودة فيها.',
  'المطلوب من ثلاث إلى خمس جمل فقط: ما الفكرة الأساسية في الوضع، ولماذا النقلة الأفضل أقوى، ثم قاعدة عملية واحدة يتذكرها اللاعب.',
  'ضع كل نقلة أو مربع بين قوسين مزدوجين هكذا {{Nf3}}. لا تستخدم عناوين ولا قوائم ولا رموز تنسيق.',
].join('\n');

export function buildPrompt(request: CoachRequest): string {
  const { motif, explanation, ...facts } = request;
  return JSON.stringify({ ...facts, motif: motif ? MOTIF_AR[motif] : null, offlineCoach: plain(explanation) }, null, 1);
}

class CoachError extends Error {}

function explainStatus(status: number): string {
  if (status === 400) return 'رفض المزوّد الطلب. راجع اسم الموديل في الإعدادات.';
  if (status === 401 || status === 403) return 'المفتاح غير صحيح أو لا يملك صلاحية. راجعه في الإعدادات.';
  if (status === 404) return 'اسم الموديل غير موجود عند هذا المزوّد. عدّله في الإعدادات.';
  if (status === 429) return 'وصلت إلى حد الاستخدام عند المزوّد. انتظر قليلًا ثم حاول.';
  if (status >= 500) return 'خدمة المزوّد متوقفة مؤقتًا. حاول بعد قليل.';
  return `رد غير متوقع من المزوّد (${status}).`;
}

async function post<T>(url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(60_000);
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new CoachError('تأخر الرد أكثر من دقيقة. حاول مرة أخرى.');
    throw new CoachError(
      url.includes('localhost') || url.includes('127.0.0.1')
        ? 'لم أصل إلى Ollama. شغّله واسمح لهذا الموقع عبر OLLAMA_ORIGINS.'
        : 'لا يوجد اتصال بالإنترنت، أو أن المتصفح منع الطلب.',
    );
  }
  if (!response.ok) throw new CoachError(explainStatus(response.status));
  return (await response.json()) as T;
}

/** One adapter per provider: same input, plain text out. */
const ADAPTERS: Record<ActiveProvider, (o: { system: string; prompt: string; model: string; key: string; baseUrl: string; signal?: AbortSignal }) => Promise<string>> = {
  async gemini({ system, prompt, model, key, signal }) {
    const data = await post<{ candidates?: { content?: { parts?: { text?: string }[] } }[] }>(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': key },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] },
      signal,
    );
    return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  },

  async openai({ system, prompt, model, key, signal }) {
    const data = await post<{ choices?: { message?: { content?: string } }[] }>(
      'https://api.openai.com/v1/chat/completions',
      { authorization: `Bearer ${key}` },
      { model, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] },
      signal,
    );
    return data.choices?.[0]?.message?.content ?? '';
  },

  async anthropic({ system, prompt, model, key, signal }) {
    const data = await post<{ content?: { type: string; text?: string }[] }>(
      'https://api.anthropic.com/v1/messages',
      { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      { model, max_tokens: 2048, system, messages: [{ role: 'user', content: prompt }] },
      signal,
    );
    return (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
  },

  async ollama({ system, prompt, model, baseUrl, signal }) {
    const data = await post<{ message?: { content?: string } }>(
      `${baseUrl.replace(/\/+$/, '')}/api/chat`,
      {},
      { model, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] },
      signal,
    );
    return data.message?.content ?? '';
  },
};

/** Strips leftovers such as <think> blocks and Markdown marks from the reply. */
export function cleanReply(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*`_]{1,3}/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

async function run(system: string, prompt: string, signal?: AbortSignal): Promise<string> {
  const { profile, secrets } = profileStore.get();
  const provider = profile.settings.llmProvider;
  if (provider === 'none') throw new CoachError('اختر مزوّدًا في الإعدادات أولًا.');
  const key = keyFor(provider, secrets);
  if (PROVIDERS[provider].keyField && !key) throw new CoachError('أضف مفتاح المزوّد في الإعدادات أولًا.');
  const text = cleanReply(
    await ADAPTERS[provider]({ system, prompt, model: profile.settings.llmModel[provider], key, baseUrl: profile.settings.ollamaUrl, signal }),
  );
  if (!text) throw new CoachError('وصل رد فارغ. جرّب موديلًا آخر.');
  return text;
}

export const askCoach = (request: CoachRequest, signal?: AbortSignal): Promise<string> => run(SYSTEM, buildPrompt(request), signal);

/** Used by the "test" button in Settings. */
export const testCoach = (signal?: AbortSignal): Promise<string> => run('أجب بجملة عربية قصيرة واحدة.', 'قل مرحبًا للاعب شطرنج يستعد للتدريب.', signal);
