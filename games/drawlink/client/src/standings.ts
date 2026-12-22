/** Who won, in words. Pure. */

type Scored = { id: string; name: string; score: number };

/** The finale's headline: everybody with the top score is named, `selfId` first and as "You". */
export function headline(players: readonly Scored[], selfId: string): string {
  const top = Math.max(0, ...players.map((p) => p.score));
  if (top === 0) return 'Nobody scored!';
  const won = players.filter((p) => p.score === top);
  const self = won.some((p) => p.id === selfId);
  if (won.length === 1) return self ? 'You win!' : `${won[0].name} wins!`;
  // a line of names stops being a headline
  if (won.length > 3) return self ? `You and ${won.length - 1} others tie for first!` : `${won.length} players tie for first!`;
  const names = [...(self ? ['You'] : []), ...won.filter((p) => p.id !== selfId).map((p) => p.name)];
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)} win!`;
}
