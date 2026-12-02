/** Runner's server: the game and its records. Everything else is shared. */
import path from 'node:path';
import { servePlatformer } from '@tggame/base/platformer/server/serve';
import { send } from '@tggame/base/server/peers';
import { Game } from './sim/game.js';
import { loadRecords, saveRecords } from './records.js';
import { isClientMessage, type ServerMessage } from '../../shared/src/protocol.js';
import { MATCH } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8091);

/** Where the best time on each course is kept between restarts. */
const RECORDS_FILE = path.resolve(process.cwd(), process.env.RECORDS_FILE ?? 'records.json');

let toAll: (msg: ServerMessage) => void = () => {};

const game = new Game({
  records: loadRecords(RECORDS_FILE),
  onRecord: (records) => {
    saveRecords(RECORDS_FILE, records);
    toAll({ type: 'records', records });
  },
});

({ toAll } = servePlatformer({
  game,
  title: 'Last Survivor Run',
  port: PORT,
  devPort: 5174,
  capacity: MATCH.capacity,
  isMessage: isClientMessage,
  welcomed: (ws) => send(ws, { type: 'records', records: game.records } satisfies ServerMessage),
}));
