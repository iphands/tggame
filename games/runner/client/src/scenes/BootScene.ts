import Phaser from 'phaser';
import { makeCommonTextures, makeCourseTextures } from '../art/sprites';

/** Bakes all procedural textures once, then hands off to the lobby. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    makeCommonTextures(this, ['boomstick', 'bombs', 'smg', 'rockets', 'railgun', 'shield', 'life', 'shoes']);
    makeCourseTextures(this);
    this.scene.start('Lobby');
  }
}
