import { db, type LocalWallpaper, type Secrets, type SessionMode, type Settings, type UserProfile } from '@/db/dojoDb';
import { DEFAULT_PLAYER } from './brand';
import { rememberName } from './players';
import { createStore, useStore } from './store';

export const DEFAULT_SETTINGS: Settings = {
  appIcon: 'luffy',
  boardTheme: 'wood',
  pieceSet: 'maestro',
  glowColor: 'auto',
  interactiveBoard: true,
  interactivePieces: true,
  surface: 'auto',
  wallpaper: 'none',
  wallpaperFit: 'whole',
  wallpaperOpacity: 0.62,
  wallpaperBlur: 0,
  sound: true,
  volume: 0.8,
  vibration: true,
  wakeLock: true,
  coordinates: true,
  legalDots: true,
  autoQueen: false,
  blunderGuard: 'auto',
  antiTilt: true,
  antiGuess: 'auto',
  timeCoach: true,
  sessionMode: 60,
  sidebarCollapsed: false,
  openRating: 0,
  levelAt: 0,
  // Always empty: everyone types their own names.
  chesscomUser: '',
  lichessUser: '',
  fetchCount: 3,
  rapidOnlyFetch: true,
  tidyGames: true,
  usernames: '',
  llmProvider: 'none',
  llmModel: {
    gemini: 'gemini-3.8-flash',
    openai: 'gpt-5.4-mini',
    anthropic: 'claude-haiku-5-5',
    ollama: 'llama3.1',
  },
  ollamaUrl: 'http://localhost:11434',
  syncEnabled: false,
  supabaseUrl: '',
};

/** The weakest and strongest bots, and where a new player starts before choosing a level. */
export const MIN_RATING = 500;
export const START_RATING = 1000;
export const MAX_RATING = 2500;

function freshProfile(): UserProfile {
  const now = Date.now();
  return {
    id: 'me',
    name: DEFAULT_PLAYER,
    createdAt: now,
    // Zero, so the first real edit (or a synced profile) always wins the merge.
    updatedAt: 0,
    onboarded: false,
    rating: START_RATING,
    peakRating: START_RATING,
    tacticsRating: START_RATING,
    ratedGames: 0,
    settings: DEFAULT_SETTINGS,
  };
}

interface ProfileState {
  ready: boolean;
  profile: UserProfile;
  secrets: Secrets;
  customWallpaper: string;
}

export const profileStore = createStore<ProfileState>({
  ready: false,
  profile: freshProfile(),
  secrets: { id: 'secrets', updatedAt: 0 },
  customWallpaper: '',
});

/** Earlier defaults that their providers have switched off or replaced. A model the player typed is left alone. */
const OLD_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.0-flash', 'gpt-4o-mini', 'claude-sonnet-4-20250514']);

export function currentModels(saved: Partial<Settings['llmModel']> | undefined): Settings['llmModel'] {
  const kept = Object.entries(saved ?? {}).filter(([, model]) => model && !OLD_MODELS.has(model));
  return { ...DEFAULT_SETTINGS.llmModel, ...Object.fromEntries(kept) };
}

/** Versions before 1.1 kept one shared name box. Its first name moves to the Chess.com box. */
export function splitNames(saved: Partial<Settings> | undefined): Partial<Settings> {
  if (!saved || saved.chesscomUser !== undefined || !saved.usernames) return saved ?? {};
  const [first = '', ...rest] = saved.usernames.split(/[,،\s]+/).filter(Boolean);
  return { ...saved, chesscomUser: first, usernames: rest.join(', ') };
}

/** The deeper lines opened at 1800 before 1.1.3. Whoever opened them early keeps them. */
export const keepOpened = (saved: number | undefined): number => (saved && saved >= 1800 ? Math.max(2000, saved) : (saved ?? 0));

/** Legacy 180-minute (3h) sessions map cleanly to the realistic 90-minute deep session. */
export const normalizeSessionMode = (saved: number | undefined): SessionMode => (saved === 30 || saved === 60 || saved === 90 ? saved : saved && saved > 60 ? 90 : 60);

function withDefaults(profile: UserProfile): UserProfile {
  return {
    ...freshProfile(),
    ...profile,
    // The default name before 1.1.
    name: profile.name === 'لاعب الدوجو' ? DEFAULT_PLAYER : profile.name,
    settings: {
      ...DEFAULT_SETTINGS,
      ...splitNames(profile.settings),
      sessionMode: normalizeSessionMode(profile.settings?.sessionMode),
      llmModel: currentModels(profile.settings?.llmModel),
      openRating: keepOpened(profile.settings?.openRating),
    },
  };
}

export async function loadProfile(): Promise<void> {
  const [profile, secrets, wallpaper] = await Promise.all([
    db.userProfile.get('me'),
    db.userProfile.get('secrets'),
    db.userProfile.get('wallpaper'),
  ]);
  profileStore.set({
    ready: true,
    profile: profile ? withDefaults(profile as UserProfile) : freshProfile(),
    secrets: (secrets as Secrets | undefined) ?? { id: 'secrets', updatedAt: 0 },
    customWallpaper: (wallpaper as LocalWallpaper | undefined)?.dataUrl ?? '',
  });
}

export async function updateProfile(patch: Partial<Omit<UserProfile, 'id'>>): Promise<void> {
  const profile: UserProfile = { ...profileStore.get().profile, ...patch, updatedAt: Date.now() };
  profileStore.set({ profile });
  if (patch.name !== undefined) rememberName(patch.name);
  await db.userProfile.put(profile);
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  await updateProfile({ settings: { ...profileStore.get().profile.settings, ...patch } });
}

export async function updateSecrets(patch: Partial<Omit<Secrets, 'id'>>): Promise<void> {
  const secrets: Secrets = { ...profileStore.get().secrets, ...patch, updatedAt: Date.now() };
  profileStore.set({ secrets });
  await db.userProfile.put(secrets);
}

export async function updateCustomWallpaper(dataUrl: string): Promise<void> {
  profileStore.set({ customWallpaper: dataUrl });
  if (dataUrl) {
    const row: LocalWallpaper = { id: 'wallpaper', dataUrl, updatedAt: Date.now() };
    await db.userProfile.put(row);
  } else await db.userProfile.delete('wallpaper');
}

export const useProfile = (): UserProfile => useStore(profileStore, (s) => s.profile);
export const useSettings = (): Settings => useStore(profileStore, (s) => s.profile.settings);
export const useSecrets = (): Secrets => useStore(profileStore, (s) => s.secrets);
export const useCustomWallpaper = (): string => useStore(profileStore, (s) => s.customWallpaper);
export const getSettings = (): Settings => profileStore.get().profile.settings;
export const getProfile = (): UserProfile => profileStore.get().profile;

/** Every name the player uses, from the two account boxes and from earlier PGN imports. */
export const knownNames = (s: Pick<Settings, 'chesscomUser' | 'lichessUser' | 'usernames'>): string => [s.chesscomUser, s.lichessUser, s.usernames].filter(Boolean).join(', ');

export const clampRating = (r: number): number => Math.round(Math.min(MAX_RATING, Math.max(MIN_RATING, r)));

/** Lines and time controls open with the rating, or earlier when the player opens them. */
export const contentRating = (profile: Pick<UserProfile, 'rating' | 'settings'>): number => Math.max(profile.rating, profile.settings.openRating || 0);
export const openContent = (rating: number): Promise<void> => updateSettings({ openRating: Math.max(getSettings().openRating || 0, rating) });

/** The guard is meant for players up to 1500; 'auto' switches it off above that. */
export function guardActive(settings: Settings, rating: number): boolean {
  if (settings.blunderGuard === 'on') return true;
  if (settings.blunderGuard === 'off') return false;
  return rating <= 1500;
}

/** Anti-guessing trains calculating the opponent's reply; 'auto' activates it from 1100 onwards. */
export function antiGuessMode(value: Settings['antiGuess']): 'auto' | 'on' | 'off' {
  if (value === true || value === 'on') return 'on';
  if (value === false || value === 'off') return 'off';
  return 'auto';
}

export function antiGuessActive(settings: Pick<Settings, 'antiGuess'>, rating: number): boolean {
  const mode = antiGuessMode(settings.antiGuess);
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return rating >= 1100;
}
