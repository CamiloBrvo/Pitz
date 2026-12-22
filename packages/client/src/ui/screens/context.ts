import type { AppApi, MatchRequest } from '../../app/contracts.ts';
import type { Career } from '../../solo/career.ts';

export type Page = 'quick' | 'solo' | 'online' | 'settings' | 'history' | 'credits' | 'stats';
export type Sound = 'hover' | 'click' | 'back' | 'win' | 'lose';

/** Ce que chaque écran reçoit de `createUi`. */
export interface Ctx {
  readonly app: AppApi;
  readonly career: Career;
  /** Reconstruit la page courante en gardant le focus. */
  refresh(): void;
  /** Reconstruit tout (changement de langue ou de taille). */
  refreshAll(): void;
  play(request: MatchRequest): void;
  /** Le prochain appui sur une touche ou un bouton de souris est donné à `take`, sinon annulé par Échap. */
  capture(take: (code: string | null) => void): void;
}
