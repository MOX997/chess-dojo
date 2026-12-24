/**
 * Several people can use the app on one device. Each has a separate database, so ratings,
 * games and settings never mix. The first player keeps the original database name.
 */
export interface PlayerEntry {
  /** Empty for the first player. */
  id: string;
  name: string;
}

interface PlayersState {
  active: string;
  list: PlayerEntry[];
}

const KEY = 'tarqia-players';
const FIRST: PlayersState = { active: '', list: [{ id: '', name: '' }] };

export function readPlayers(): PlayersState {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PlayersState | null;
    if (!saved?.list?.length) return FIRST;
    return { active: saved.list.some((p) => p.id === saved.active) ? saved.active : saved.list[0].id, list: saved.list };
  } catch {
    return FIRST; // Private mode, or running outside a browser.
  }
}

const write = (state: PlayersState): void => localStorage.setItem(KEY, JSON.stringify(state));

/** Fixed when the app starts: switching players reloads the page. */
const ACTIVE = readPlayers().active;

export const activePlayer = (): string => ACTIVE;
export const databaseName = (id = ACTIVE): string => (id ? `chess-dojo-${id}` : 'chess-dojo');
/** localStorage keys that belong to one player. */
export const scoped = (key: string, id = ACTIVE): string => (id ? `${key}:${id}` : key);

/** Keeps the list readable: the name shown there follows the name in the player's own settings. */
export function rememberName(name: string): void {
  try {
    const state = readPlayers();
    const mine = state.list.find((p) => p.id === ACTIVE);
    if (mine && mine.name !== name) write({ ...state, list: state.list.map((p) => (p.id === ACTIVE ? { ...p, name } : p)) });
  } catch {
    /* The name is only a label. */
  }
}

const restart = (): void => location.assign(import.meta.env.BASE_URL);

/** `prepare` leaves things for the other player to find when the page has reloaded. */
export function switchPlayer(id: string, prepare?: (id: string) => void): void {
  prepare?.(id);
  write({ ...readPlayers(), active: id });
  restart();
}

export function addPlayer(name: string, prepare?: (id: string) => void): void {
  const state = readPlayers();
  const id = `p${Date.now().toString(36)}`;
  prepare?.(id);
  write({ active: id, list: [...state.list, { id, name }] });
  restart();
}

/** Takes a player off the list after their database was deleted. Someone else becomes active. */
export function forgetPlayer(id: string, after?: () => void): void {
  const mine = (key: string) =>
    id
      ? key.endsWith(`:${id}`) || key.includes(`:${id}-`)
      : /^(dojo|woodpecker)-|^tarqia-auth-gate$/.test(key) && !/:p[0-9a-z]{6,10}(?:-|$)/.test(key);
  for (const key of Object.keys(localStorage)) if (mine(key)) localStorage.removeItem(key);
  const list = readPlayers().list.filter((p) => p.id !== id);
  if (list.length) write({ active: list[0].id, list });
  else localStorage.removeItem(KEY);
  after?.();
  restart();
}
