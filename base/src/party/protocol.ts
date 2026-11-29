/** The messages every party game takes before and after its own: joining, the lobby, starting, going again. */

export type LobbyMessage =
  | { type: 'join'; name?: string; token?: string; watch?: boolean }
  /** Only watch from now on (`on`), or ask for a seat again. */
  | { type: 'watch'; on: boolean }
  | { type: 'leave' }
  | { type: 'rename'; name: string }
  | { type: 'addBot' }
  | { type: 'removeBot' }
  | { type: 'start' }
  | { type: 'again' }
  | { type: 'abort' };

/** The lobby messages that carry nothing: a game adds its own and checks the set first. */
export const LOBBY_NO_ARGS = ['leave', 'addBot', 'removeBot', 'start', 'again', 'abort'] as const;

/**
 * Shape check for the lobby messages that carry something. A game's own check calls this from the
 * `default` of its switch, so its own messages (the frequent ones) never pass through here.
 */
export function isLobbyMessage(m: Record<string, unknown>): boolean {
  switch (m.type) {
    case 'join':
      return (
        (m.name === undefined || typeof m.name === 'string') &&
        (m.token === undefined || (typeof m.token === 'string' && m.token.length <= 64)) &&
        (m.watch === undefined || typeof m.watch === 'boolean')
      );
    case 'watch':
      return typeof m.on === 'boolean';
    case 'rename':
      return typeof m.name === 'string' && m.name.length <= 64;
    default:
      return false;
  }
}
