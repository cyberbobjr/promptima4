# Changelog

All notable changes to **Promptima IV** are documented in this file.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Town doors: the plain and locked door tiles (0x3B and 0x3A) were swapped, so O)pen refused almost every door (one could not leave the inn room at Skara Brae, nor open the doors of Lord British's castle). O)pen and J)immy now follow the original: east or west only, one open door at a time for 5 turns, no message after a successful Jimmy (#2).

## [1.0.0] - 2026-11-30

### Added
- **1987 / 2026 edition toggle**: bundled original 1987 assets with an `87/26` toggle knob directly on the title screen (`a741cdb`).
- **Classic title menu navigation**: arrow-key and mouse navigation added to the 1987 classic title screen (`1f971a9`).
- **Bilingual dialogue keywords**: when playing in French, original English keywords (`name`, `job`, `health`, `look`, `bye`, `join`, `give`, NPC keywords, Lord British, Hawkwind, taverns) are now accepted alongside French ones (`0b5f2bf`).
- **French stone color aliases**: masculine forms (`bleu`, `vert`, `blanc`, `noir`) are accepted in addition to feminine forms at dungeon and Abyss altars (`0b5f2bf`).

### Fixed
- **Town NPC follow soft-lock**: ported the original `AVATAR.EXE` town NPC movement rules (`1000:5293`) so following NPCs no longer trap the player (`3a7e5c3`).

## [0.9.0] - 2026-10-13

Initial playable release of the TypeScript / three.js reimplementation of *Ultima IV: Quest of the Avatar*.

### Added
- **Complete game engine**: overworld, towns, castles, 3D dungeons, combat arenas, shrines, spells, shops, Hawkwind, Lord British, Codex endgame, and save/resume.
- **2026 Edition visuals**: layered tile pack (PixelLab), animated characters and monsters, modern title screen, illustrated character creation, shrine visions, and Codex cards.
- **Audio**: original PC-speaker sound effects + modern sound pack (ElevenLabs) and scene music (Suno), with in-game music toggle.
- **Interface & controls**: responsive HTML HUD, collapsible command bar, inventory/spells/help/worldmap/settings/debug panels, mouse and touch support, PWA support.
- **Localization (EN / FR)**: full UI and game text i18n, French dialogues and typography, accent-insensitive input, bilingual `O/N` and `Y/N` prompts.
- **Packaging & deployment**: Cloudflare deployment (`promptima.app`), itch.io build (`npm run build:itch`), Tauri v2 desktop wrapper, MIT license and devlog.
