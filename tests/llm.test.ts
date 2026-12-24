import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askCoach, buildPrompt, cleanReply, llmReady, type CoachRequest } from '@/coach/llmCoach';
import type { LlmProvider } from '@/db/dojoDb';
import { DEFAULT_SETTINGS, profileStore } from '@/lib/settings';

const request: CoachRequest = {
  fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', side: 'white', played: 'Nxe5', best: 'Bb5', bestLine: ['Bb5', 'a6'], replyLine: ['Nxe5'],
  evalBefore: '+0.3', evalAfter: '-2.6', motif: 'hangingPiece', explanation: 'وضعتَ الحصان على {{e5}}.', playerElo: 1200, isPlayer: true,
};
const setProvider = (llmProvider: LlmProvider, secrets = {}) =>
  profileStore.set((s) => ({ profile: { ...s.profile, settings: { ...DEFAULT_SETTINGS, llmProvider } }, secrets: { id: 'secrets' as const, updatedAt: 0, ...secrets } }));

const calls: { url: string; init: RequestInit }[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: {} };
beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
});
afterEach(() => vi.unstubAllGlobals());

const answer = 'الفكرة في {{Bb5}}.';
describe('language-model coach', () => {
  it.each([
    ['gemini', { geminiKey: 'g-key' }, { candidates: [{ content: { parts: [{ text: answer }] } }] }, /generativelanguage\.googleapis\.com\/v1beta\/models\/.+:generateContent$/, 'x-goog-api-key', 'g-key'],
    ['openai', { openaiKey: 'o-key' }, { choices: [{ message: { content: answer } }] }, /api\.openai\.com\/v1\/chat\/completions$/, 'authorization', 'Bearer o-key'],
    ['anthropic', { anthropicKey: 'a-key' }, { content: [{ type: 'text', text: answer }] }, /api\.anthropic\.com\/v1\/messages$/, 'x-api-key', 'a-key'],
  ] as const)('%s: right address, right header, right field', async (provider, secrets, body, url, header, value) => {
    setProvider(provider, secrets);
    reply = { status: 200, body };
    expect(await askCoach(request)).toBe(answer);
    expect(calls[0].url).toMatch(url);
    expect(calls[0].url).not.toContain(value); // keys never travel in the address
    expect((calls[0].init.headers as Record<string, string>)[header]).toBe(value);
    expect(String(calls[0].init.body)).toContain('Nxe5');
  });

  it('ollama: talks to the local address without a key', async () => {
    setProvider('ollama');
    reply = { status: 200, body: { message: { content: `<think>…</think>**${answer}**` } } };
    expect(await askCoach(request)).toBe(answer);
    expect(calls[0].url).toBe('http://localhost:11434/api/chat');
  });

  it('stays off until a provider and a key are set', async () => {
    setProvider('none');
    expect(llmReady(profileStore.get().profile.settings)).toBe(false);
    setProvider('openai');
    expect(llmReady(profileStore.get().profile.settings)).toBe(false);
    await expect(askCoach(request)).rejects.toThrow(/أضف مفتاح/);
    expect(calls).toHaveLength(0);
  });

  it('explains failures in Arabic', async () => {
    setProvider('gemini', { geminiKey: 'g' });
    for (const [status, text] of [[401, /المفتاح/], [404, /اسم الموديل/], [429, /حد الاستخدام/], [503, /متوقفة/]] as const) {
      reply = { status, body: {} };
      await expect(askCoach(request)).rejects.toThrow(text);
    }
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(askCoach(request)).rejects.toThrow(/اتصال/);
  });

  it('sends facts, not markup', () => {
    const prompt = buildPrompt(request);
    expect(prompt).toContain('"best": "Bb5"');
    expect(prompt).not.toContain('{{');
    expect(cleanReply('## عنوان\n\n**نص** ثم {{Qh7#}}')).toBe('عنوان\nنص ثم {{Qh7#}}');
  });
});
