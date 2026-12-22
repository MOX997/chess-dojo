import { db, type LocalWallpaper, type Secrets, type Settings, type UserProfile } from '@/db/dojoDb';
import { createStore, useStore } from './store';

export const DEFAULT_SETTINGS: Settings = {
  boardTheme: 'wood',
  pieceSet: 'maestro',
  glowColor: 'auto',
  interactiveBoard: true,
  interactivePieces: true,
  wallpaper: 'none',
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
  antiGuess: false,
  timeCoach: true,
  sessionMode: 60,
  sidebarCollapsed: false,
  usernames: '',
  llmProvider: 'none',
  llmModel: {
    gemini: 'gemini-2.5-flash',
    openai: 'gpt-4o-mini',
    anthropic: 'claude-sonnet-4-20250514',
    ollama: 'llama3.1',
  },
  ollamaUrl: 'http://localhost:11434',
  syncEnabled: false,
  supabaseUrl: '',
};

export const MIN_RATING = 1100;
export const MAX_RATING = 2500;

function freshProfile(): UserProfile {
  const now = Date.now();
  return {
    id: 'me',
    name: 'لاعب الدوجو',
    createdAt: now,
    // Zero, so the first real edit (or a synced profile) always wins the merge.
    updatedAt: 0,
    onboarded: false,
    rating: MIN_RATING,
    peakRating: MIN_RATING,
    tacticsRating: MIN_RATING,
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

function withDefaults(profile: UserProfile): UserProfile {
  return {
    ...freshProfile(),
    ...profile,
    settings: {
      ...DEFAULT_SETTINGS,
      ...profile.settings,
      llmModel: { ...DEFAULT_SETTINGS.llmModel, ...profile.settings?.llmModel },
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

export const clampRating = (r: number): number => Math.round(Math.min(MAX_RATING, Math.max(MIN_RATING, r)));

/** The guard is meant for 1100–1500; 'auto' switches it off above that. */
export function guardActive(settings: Settings, rating: number): boolean {
  if (settings.blunderGuard === 'on') return true;
  if (settings.blunderGuard === 'off') return false;
  return rating <= 1500;
}
