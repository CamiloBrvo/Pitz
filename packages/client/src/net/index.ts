import { NetLobby, defaultUrl, type Lobby } from './lobby.ts';

export type { ErrorCode, Lobby, QuickMessage } from './lobby.ts';

export function createLobby(url?: string): Lobby { return new NetLobby(url ?? defaultUrl(location)); }
