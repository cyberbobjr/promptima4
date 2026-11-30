import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Game } from "../src/game/game";
import type { Npc, TownMap } from "../src/game/maps";
import { moveNpcs } from "../src/game/places";
import { setSeed } from "../src/game/rng";
import { T } from "../src/game/tiles";

function makeTown(npcs: Npc[], tiles?: Uint8Array): TownMap {
  return {
    kind: "town",
    loc: { id: 10, kind: 1, x: 0, y: 0, name: "Skara Brae" } as TownMap["loc"],
    level: 0,
    width: 32,
    height: 32,
    tiles: tiles ?? new Uint8Array(32 * 32).fill(T.BRICK_FLOOR),
    npcs,
    dialogues: [],
  };
}

function makeGame(px: number, py: number): Game {
  return { px, py, pendingAttack: null } as unknown as Game;
}

describe("town NPC movement (1000:5293 / 1000:51A7)", () => {
  it("does not soft-lock the player when a follow shopkeeper stands to their left in Skara Brae", () => {
    const skara = JSON.parse(fs.readFileSync(path.resolve("assets/original/maps/towns/skara.json"), "utf8"));
    const tiles = new Uint8Array(skara.tiles);

    // Player inside the Skara Brae Inn / Food-for-Thought alcove, shopkeeper immediately to the left.
    for (const seed of [1, 7, 42, 1337, 9999]) {
      setSeed(seed);
      const shopkeeper: Npc = {
        index: 28, tile: 0x53, x: 24, y: 15, prevX: 24, prevY: 15,
        movement: 0x80, talk: 0, dialogue: null,
      };
      const town = makeTown([shopkeeper], tiles);
      const g = makeGame(25, 15);

      let escaped = false;
      for (let turn = 0; turn < 20; turn++) {
        // Alternate stepping North/South inside the alcove (y = 14..16)
        g.py = turn % 2 === 0 ? 14 : 15;
        moveNpcs(g, town);
        // West square is now free -> player can step West to leave the alcove
        if (!(shopkeeper.x === g.px - 1 && shopkeeper.y === g.py)) {
          escaped = true;
          break;
        }
      }
      expect(escaped).toBe(true);
    }
  });

  it("keeps fixed NPCs stationary and lets follow NPCs stay adjacent without attacking", () => {
    setSeed(123);
    const fixed: Npc = { tile: 0x52, x: 10, y: 10, prevX: 10, prevY: 10, movement: 0, talk: 0, dialogue: null };
    const follower: Npc = { tile: 0x53, x: 14, y: 15, prevX: 14, prevY: 15, movement: 0x80, talk: 0, dialogue: null };
    const town = makeTown([fixed, follower]);
    const g = makeGame(15, 15);

    moveNpcs(g, town);
    expect([fixed.x, fixed.y]).toEqual([10, 10]);
    expect([follower.x, follower.y]).toEqual([14, 15]);
    expect(g.pendingAttack).toBeNull();
  });

  it("triggers pendingAttack when a hostile NPC is adjacent", () => {
    setSeed(123);
    const guard: Npc = { tile: T.GUARD, x: 14, y: 15, prevX: 14, prevY: 15, movement: 0xff, talk: 0, dialogue: null, hostile: true };
    const town = makeTown([guard]);
    const g = makeGame(15, 15);

    moveNpcs(g, town);
    expect(g.pendingAttack).toEqual({ tile: T.GUARD, x: 14, y: 15 });
  });

  it("blocks NPCs on closed doors but allows stepping onto chests", () => {
    setSeed(1);
    const tiles = new Uint8Array(32 * 32).fill(T.BRICK_FLOOR);
    tiles[15 * 32 + 13] = T.DOOR;
    const follower: Npc = { tile: 0x53, x: 12, y: 15, prevX: 12, prevY: 15, movement: 0x80, talk: 0, dialogue: null };
    const chest: Npc = { tile: T.CHEST, x: 12, y: 16, prevX: 12, prevY: 16, movement: 0, talk: 0, dialogue: null };
    const town = makeTown([follower, chest], tiles);

    // Blocked by closed door to the east (sy == 0, sx == +1)
    const g1 = makeGame(15, 15);
    moveNpcs(g1, town);
    expect([follower.x, follower.y]).toEqual([12, 15]);

    // Can step south onto the chest (sx == 0, sy == +1)
    const g2 = makeGame(12, 18);
    moveNpcs(g2, town);
    expect([follower.x, follower.y]).toEqual([12, 16]);
  });
});
