/**
 * The HUD lives in its own scene layered over the course so the course camera
 * can zoom and follow on small screens while the HUD stays put. The scene is
 * base's kit; the cards, the clock and the match length are this game's.
 */
import { makeHudScene } from '@tggame/base/platformer/client/scenes';
import { MATCH } from '../../../shared/src/constants';
import { store } from '../store';
import { Hud } from '../view/hud';

export const HudScene = makeHudScene({
  store,
  durationMs: MATCH.durationMs,
  makeHud: (scene, touchMode, scale) => new Hud(scene, touchMode, scale),
});
