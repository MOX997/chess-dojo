/**
 * Small working states that live in the browser's own storage, such as a running Woodpecker cycle,
 * also travel with the account: each one gets a row beside the training records, and a device that
 * receives a newer row puts it back where the page looks for it.
 */
import { db, type ProgressRecord } from '@/db/dojoDb';
import { scoped } from './players';

export type Carried = 'woodpecker-set';

const seenKey = (name: Carried): string => scoped(`dojo-carry:${name}`);

/** Puts the state on its way. Call it after the state itself was saved. */
export async function carry(name: Carried, state: unknown, now = Date.now()): Promise<void> {
  localStorage.setItem(seenKey(name), String(now));
  // `at: 0` keeps the row out of everything that counts today's training.
  await db.progressRecords.put({ id: `carry:${name}`, kind: 'carry', at: 0, updatedAt: now, ref: name, score: 0, data: { state } });
}

/** Unpacks what another device sent, or what a backup brought. */
export async function unpackCarried(): Promise<void> {
  const rows: ProgressRecord[] = await db.progressRecords.where('kind').equals('carry').toArray();
  for (const row of rows) {
    const name = row.ref as Carried;
    const seen = Number(localStorage.getItem(seenKey(name))) || 0;
    if (!row.data || (row.updatedAt ?? 0) <= seen) continue;
    if (row.data.state) localStorage.setItem(scoped(name), JSON.stringify(row.data.state));
    else localStorage.removeItem(scoped(name));
    localStorage.setItem(seenKey(name), String(row.updatedAt));
  }
  // A state from before states travelled has no row yet.
  const old = localStorage.getItem(scoped('woodpecker-set'));
  if (old && !rows.some((r) => r.ref === 'woodpecker-set')) await carry('woodpecker-set', JSON.parse(old));
}
