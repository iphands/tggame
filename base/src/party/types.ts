/** What a party game tells every screen about each person at the table. Types only: safe in the browser. */
export type SeatView = {
  id: string;
  name: string;
  color: string;
  bot: boolean;
  connected: boolean;
  /** Not playing right now: the table is full, they arrived while a game was on, or they only watch. */
  spectator: boolean;
  /** Here only to watch (a TV in the room): never given a seat. */
  watcher: boolean;
};
