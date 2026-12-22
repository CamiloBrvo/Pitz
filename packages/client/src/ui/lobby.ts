/** Forme attendue de packages/client/src/net/index.ts, chargé seulement à l'ouverture de l'écran en ligne. */
import type { ModeName } from '@pitz/game-core';
import type { GameSession } from '../app/contracts.ts';

export type QuickMessage = 'hello' | 'wellPlayed' | 'thanks' | 'sorry' | 'mine' | 'yours';
export const QUICK_MESSAGES: readonly QuickMessage[] = ['hello', 'mine', 'yours', 'wellPlayed', 'thanks', 'sorry'];
export interface Lobby {
  readonly status: 'idle' | 'connecting' | 'waiting' | 'playing' | 'error';
  readonly code: string | null;
  readonly players: readonly { name: string; team: 0 | 1; you: boolean; bot: boolean; ready: boolean }[];
  readonly ping: number;
  readonly error: string | null;
  onChange: (() => void) | null;
  onMatch: ((session: GameSession) => void) | null;
  onMessage: ((from: string, message: QuickMessage) => void) | null;
  host(name: string, mode: ModeName): void;
  join(code: string, name: string): void;
  quick(name: string): void;
  ready(value: boolean): void;
  team(team: 0 | 1): void;
  send(message: QuickMessage): void;
  leave(): void;
}

// glob plutôt que import() : la page reste utilisable si le module réseau manque.
const modules = import.meta.glob<{ createLobby(url?: string): Lobby }>('../net/index.ts');
export async function loadLobby(): Promise<Lobby> {
  const load = modules['../net/index.ts'];
  if (!load) throw new Error('net module missing');
  return (await load()).createLobby();
}
