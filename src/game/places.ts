// Places: entering towns, castles, dungeons and shrines, townsfolk movement, floors, T)alk, O)pen, J)immy.
import { assets } from "../assets/store";
import { MAP_ENTRY } from "../data/tables";
import type { Game } from "./game";
import { LocKind, locationAt, SHRINES, VIRTUES, type LocationDef } from "./locations";
import { DIRS, setTile, tileAt, type Npc, type TownMap } from "./maps";
import { rand, rand8 } from "./rng";
import { talkTo } from "./talk";
import { isTalkOver, slowChance, T, tileFlags, Walk } from "./tiles";
import { runDungeon } from "./dungeon";
import { MSG_CORE } from "./texts/core";
import { TALK } from "./town/strings";
import { playEffect, SFX } from "../audio/speaker";
import { cue } from "../audio/sounds";

/** Signed byte sign (-1, 0, +1), 1000:4FD7 on CBW(rand8()). */
const randStep = () => Math.sign((rand8() << 24) >> 24);

/** 1000:4E94: whether town NPC `n` may enter `(nx, ny)`. */
function npcCanEnter(g: Game, town: TownMap, n: Npc, nx: number, ny: number): boolean {
  if (nx < 0 || ny < 0 || nx >= 32 || ny >= 32) return false;
  const t = tileAt(town, nx, ny);
  // 1000:29EF: slow terrain refuses the step probabilistically
  const slow = slowChance(t);
  if (slow && rand(1000) < slow * 1000) return false;
  // 1000:4ED6: another NPC (except a chest, 0x3C) or the party blocks the square
  if (nx === g.px && ny === g.py) return false;
  if (town.npcs.some((o) => o !== n && o.tile !== T.CHEST && o.x === nx && o.y === ny)) return false;
  // 1000:4F12: 1/4 chance to refuse stepping back onto the previous square
  if (n.tile !== T.PIRATE_SHIP && nx === n.prevX && ny === n.prevY && (rand8() & 3) === 0) return false;
  // 1000:4F2E: terrain rules (townsfolk < 0x80 use Walk.Foot; sea/flying/ghost monsters in towns)
  if (n.tile < 0x80) return (tileFlags(t) & Walk.Foot) !== 0;
  if (n.tile < 0x8e) return n.tile === T.PIRATE_SHIP ? t <= 1 : t <= 2;
  const base = n.tile & ~3;
  if (n.tile === 0x8e || base === 0x94 || base === 0xb4 || base === 0xf0 || base === 0xf8 || base === 0xfc) {
    return t <= 2 || (tileFlags(t) & Walk.Foot) !== 0;
  }
  if (base === 0x9c || base === 0xec) return t >= 3 && t !== T.ENERGY_FIELD;
  return (tileFlags(t) & Walk.Foot) !== 0;
}

/** 1000:4FF8: commit a town NPC move, remembering its previous square. */
function stepNpc(n: Npc, nx: number, ny: number) {
  n.prevX = n.x;
  n.prevY = n.y;
  n.x = nx;
  n.y = ny;
}

/**
 * 1000:51A7: try one step in direction `(sx, sy)` with up to `retries` random fallbacks.
 * When `sx !== 0`, a coin flip (`rand8() & 1`) tries the horizontal step first (and stops if
 * blocked, without falling back to Y); otherwise Y is tried when `sy !== 0`, else X. Follow
 * NPCs (0x80) do not retry randomly when blocked.
 */
function tryMoveNpc(g: Game, town: TownMap, n: Npc, sx: number, sy: number, retries: number) {
  if ((rand8() & 1) && sx !== 0) {
    if (npcCanEnter(g, town, n, n.x + sx, n.y)) stepNpc(n, n.x + sx, n.y);
    return;
  }
  if (sy !== 0) {
    if (npcCanEnter(g, town, n, n.x, n.y + sy)) stepNpc(n, n.x, n.y + sy);
    return;
  }
  if (sx !== 0 && npcCanEnter(g, town, n, n.x + sx, n.y)) {
    stepNpc(n, n.x + sx, n.y);
    return;
  }
  if (n.movement === 0x80 || retries < 0) return;
  tryMoveNpc(g, town, n, randStep(), randStep(), retries - 1);
}

/**
 * Townsfolk movement at the end of a turn (1000:5293): slots walked 31..0.
 * 0 = fixed, 1 = wander (50% chance per turn), 0x80 = follow, 0xFF/hostile = attack.
 */
export function moveNpcs(g: Game, town: TownMap) {
  for (let i = town.npcs.length - 1; i >= 0; i--) {
    const n = town.npcs[i];
    if (n.movement === 0) continue;
    if (n.movement < 0x80 && !n.hostile) {
      // 1000:52B9: wander (movement == 1), moves half the turns
      if ((rand8() & 1) === 0) continue;
      tryMoveNpc(g, town, n, randStep(), randStep(), 2);
      continue;
    }
    // 1000:52DF: follow (0x80) or attack (0xFF / hostile)
    const dx = g.px - n.x, dy = g.py - n.y;
    const dist = Math.abs(dx) + Math.abs(dy);
    if (dist >= 2) {
      tryMoveNpc(g, town, n, Math.sign(dx), Math.sign(dy), 2);
    } else if (n.hostile || n.movement === 0xff) {
      g.pendingAttack = { tile: n.tile, x: n.x, y: n.y };
    }
  }
}

/** 1000:431D: the one opened door (DS:17FA/17FC, counter DS:17FE) closes again when its counter runs out; outside towns the counter is cleared. */
export function closeDoors(g: Game) {
  const d = g.openedDoor;
  if (!d) return;
  if (g.map.kind !== "town") { g.openedDoor = null; return; }
  if (--d.turns > 0) return;
  setTile(g.map, d.x, d.y, T.DOOR);
  g.openedDoor = null;
}

export async function enter(g: Game) {
  g.con.print(MSG_CORE.enter);
  if (g.map.kind !== "world" || !g.onFoot && !g.onHorse) { g.con.print(MSG_CORE.what); return; }
  // shrines (1000:4018: tile 0x1E under the party)
  const shrine = SHRINES.find((s) => s.x === g.px && s.y === g.py);
  if (shrine && tileAt(g.world, g.px, g.py) === T.SHRINE) {
    g.con.print(MSG_CORE.shrineOf + VIRTUES[shrine.virtue] + MSG_CORE.bang);
    g.con.newline();
    if (!g.onFoot) { g.con.print(MSG_CORE.onlyOnFoot); return; }
    await g.enterShrine(shrine.virtue);
    return;
  }
  const loc = locationAt(g.px, g.py);
  if (!loc) { g.con.print(MSG_CORE.what); return; }
  const t = tileAt(g.world, g.px, g.py);
  const M = MSG_CORE;
  // "ruin!\n\n", "castle!\n\n"... (DS:176C..)
  g.con.print(t === T.RUINS ? M.enterRuin : loc.kind === LocKind.Castle ? M.enterCastle : loc.kind === LocKind.Village ? M.enterVillage : loc.kind === LocKind.Dungeon ? M.enterDungeon : M.enterTowne);
  g.con.println(loc.name);
  if (loc.kind === LocKind.Dungeon) {
    g.save.location = loc.id;
    await runDungeon(g, loc);
    g.save.location = 0;
    return;
  }
  await enterTown(g, loc, 0);
}

export async function enterTown(g: Game, loc: LocationDef, level: number, at?: [number, number]) {
  const file = level === 0 ? loc.map! : loc.map2!;
  const { tiles, npcs } = await assets.town(file);
  const dialogues = await assets.talk(loc.talk!);
  const town: TownMap = {
    kind: "town", loc, level, width: 32, height: 32, tiles, dialogues,
    npcs: npcs
      // 1000:3F4A: in the virtue towns the companion (slot 31) is gone if that class is already in the party
      .filter((n) => !(n.index === 31 && loc.id >= 5 && loc.id <= 12 && g.members.some((p) => p.klass === loc.id - 5)))
      .map((n) => ({ index: n.index, tile: n.tile, x: n.x, y: n.y, prevX: n.x, prevY: n.y, movement: n.movement, talk: n.talk, dialogue: n.talk ? dialogues[n.talk - 1] ?? null : null })),
  };
  g.map = town;
  g.save.location = loc.id;
  const [x, y] = at ?? townEntry(town);
  g.setPos(x, y);
  g.openedDoor = null;
}

/** Entry square (1000:3F4A): castles at the south edge, towns/villages at the west edge. */
function townEntry(town: TownMap): [number, number] {
  const e = town.loc.kind === LocKind.Castle ? MAP_ENTRY.castle : MAP_ENTRY.towne;
  return [e.x, e.y];
}

export async function leaveTown(g: Game) {
  const loc = (g.map as TownMap).loc;
  g.map = g.world;
  g.save.location = 0;
  g.setPos(loc.x, loc.y);
  g.con.print(MSG_CORE.leaving);
}

export async function klimb(g: Game) {
  g.con.print(MSG_CORE.klimb);
  if (g.map.kind === "town" && tileAt(g.map, g.px, g.py) === T.LADDER_UP && g.map.loc.map2) {
    g.con.print(MSG_CORE.toSecondFloor);
    await enterTown(g, g.map.loc, 1, [g.px, g.py]);
    return;
  }
  // 1000:4477: the balloon takes off (DS:9320 = 1; nothing moves on the world while it flies, 1000:1C53)
  if (g.inBalloon && g.map.kind === "world") { g.con.print(MSG_CORE.altitude); g.save.balloonState = 1; return; }
  g.con.newline(); g.con.print(MSG_CORE.what);
}

export async function descend(g: Game) {
  // 1000:44EE: the balloon lands, on grass only (DS:9444 = 4), with the error buzz elsewhere
  if (g.inBalloon && g.map.kind === "world") {
    g.con.print(MSG_CORE.landBalloon);
    if (tileAt(g.map, g.px, g.py) !== T.GRASS) { await playEffect(SFX.ERROR); g.con.print(MSG_CORE.notHere); return; }
    if (g.save.balloonState === 0) { g.con.print(MSG_CORE.alreadyLanded); return; }
    g.save.balloonState = 0;
    return;
  }
  g.con.print(MSG_CORE.descend);
  if (g.map.kind === "town" && tileAt(g.map, g.px, g.py) === T.LADDER_DOWN && g.map.level === 1) {
    g.con.print(MSG_CORE.toFirstFloor);
    await enterTown(g, g.map.loc, 0, [g.px, g.py]);
    return;
  }
  g.con.newline(); g.con.print(MSG_CORE.what);
}

export async function talk(g: Game) {
  g.con.print(MSG_CORE.talk); // DS:2D68, then "Dir: " (DS:2D6E)
  const d = await g.askDir(MSG_CORE.talkDir);
  if (!d) return;
  const [dx, dy] = DIRS[d];
  let npc = g.npcAt(g.px + dx, g.py + dy);
  let counter: { x: number; y: number } | null = null;
  if (!npc && isTalkOver(tileAt(g.map, g.px + dx, g.py + dy))) {
    npc = g.npcAt(g.px + 2 * dx, g.py + 2 * dy);
    if (npc) counter = { x: g.px + dx, y: g.py + dy };
  }
  if (!npc) { g.con.print(TALK.funny); g.endTurn(); return; }
  await talkTo(g, npc, counter);
  g.endTurn();
}

/**
 * 1000:4353 O)pen: any door still open is closed first (only one at a time), then only a door east or
 * west of the party opens (dy != 0 is refused); 0x3B turns to floor 0x3E for 5 turns, 0x3A answers "Can't!"
 * (1000:1199), anything else "Not Here!" (1000:11AA). Outside towns: "Open; " and "Not Here!".
 */
export async function open(g: Game) {
  while (g.openedDoor) closeDoors(g);
  if (g.map.kind !== "town") { g.con.print(MSG_CORE.openOutside); g.con.print(MSG_CORE.notHere); g.endTurn(); return; }
  g.con.print(MSG_CORE.open);
  const d = await g.askDir("");
  if (!d) return;
  const [dx, dy] = DIRS[d];
  const x = g.px + dx, y = g.py;
  const t = dy === 0 && x >= 0 && x <= 31 ? tileAt(g.map, x, y) : -1;
  if (t === T.LOCKED_DOOR) g.con.print(MSG_CORE.cant);
  else if (t === T.DOOR) {
    g.openedDoor = { x, y, turns: 5 };
    setTile(g.map, x, y, T.BRICK_FLOOR);
    cue("door");
    g.con.print(MSG_CORE.opened);
  } else g.con.print(MSG_CORE.notHere);
  g.endTurn();
}

/**
 * 1000:43F8 J)immy: in town, a locked door 0x3A east or west of the party (dy != 0 is refused) becomes a
 * door 0x3B for one key (DS:929E), with no message; otherwise "Not Here!" (1000:11AA) or "No keys left!".
 */
export async function jimmy(g: Game) {
  g.con.print(MSG_CORE.jimmy);
  const d = await g.askDir(MSG_CORE.dir);
  if (!d) return;
  const [dx, dy] = DIRS[d];
  const x = g.px + dx, y = g.py;
  const ok = g.map.kind === "town" && dy === 0 && x >= 0 && x <= 31 && tileAt(g.map, x, y) === T.LOCKED_DOOR;
  if (!ok) g.con.print(MSG_CORE.notHere);
  else if (g.save.keys <= 0) g.con.print(MSG_CORE.noKeysLeft);
  else { g.save.keys--; setTile(g.map, x, y, T.DOOR); }
  g.endTurn();
}
