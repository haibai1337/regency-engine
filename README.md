# Regency Engine

An open-source engine for *Birthright: The Gorgon's Alliance* (1997).

**0.9-b3.1 · Beta 3 Patch 1**  |  Windows 10/11 x64  |  Portable ZIP  |  GPL-2.0-or-later

## [Download Regency Engine 0.9-b3.1 for Windows x64](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1.zip)

The **full ZIP** includes Patch 1, the Windows runtime and HD artwork. Extract it to a new folder and run `RegencyEngine.exe`. You need your own copy of the original PC game. [Full ZIP SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1.zip.sha256)

**Already on Beta 3?** [Download the small Patch 1 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1-patch.zip) · [Patch SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1-patch.zip.sha256). It works with both the original and fixed Beta 3 installations. Choose one download.

[Install and play](INSTALLATION.md) · [0.9-b3.1 release](https://github.com/haibai1337/regency-engine/releases/tag/0.9-b3.1) · [All releases](https://github.com/haibai1337/regency-engine/releases) · [Known issues](KNOWN_ISSUES.md) · [Build from source](BUILDING.md)

**Start a new Birthright 1.5 campaign.** The expanded map has a different campaign identity. Different betas share their save slots. Back up the entire `%LOCALAPPDATA%\RegencyEngine\saves` folder, including `.previous` files, before playing.

As the ruler of **Kiergard**, you begin as a vassal of the Gorgon. Your ten provinces border a dangerous frontier. In the south, choose Arron Vaumel to govern Mieres, charter a ship or follow a letter to Seaward. See the [changelog](CHANGELOG.md).

## Getting started

You need your own legally obtained copy of the original PC game. Final Beta supports the BIRTHV10 disc layout as a BIN, a single-track BIN/CUE pair or a compatible ISO.

1. Close the game. Extract the **full ZIP** to a new writable folder. If you chose the **small patch** instead, copy everything inside the extracted `RegencyEngine-0.9-b3.1-patch` folder into your Beta 3 folder beside `RegencyEngine.exe`. Merge folders and replace matching files.
2. Run `RegencyEngine.exe`. New players should select their game image and choose **Import & Continue**. Players upgrading from Beta 2 or earlier need to reimport via **Repair game files**. A complete Beta 3 import still works.

The Windows executable is unsigned and Windows may show a warning. See the [installation guide](INSTALLATION.md) for disk space, verification and repair. The [previous Beta 3 Fixed ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/RegencyEngine-0.9-b3-fixed.zip) remains available.

## A return to Anuire

The borders of your realm tell only part of the story. A rival guild can profit from your richest province, a temple can sway your subjects, and a wizard can draw power from lands far beyond their own. Choose a regent and decide where to spend your gold, influence and time.

Regency Engine runs **Birthright HD**. This free, unofficial fan project aims to keep the 1997 game playable, introduce new players to Birthright and give longtime fans a reason to return to the setting and its official publications.

## What you can play in the Final Beta

- **Legacy** has 206 provinces, 51 domains and 116 regent records. **Birthright 1.5** adds eight provinces in Mieres and ten in Kiergard for a total of 224. Expanded faction selection opens additional starts. Only a subset of regents can lead a campaign.
- **Realm management** brings together holdings, taxation, trade, diplomacy, warfare and realm magic. Strategic AI runs the other domains. Manage your characters and choose who will take the field.
- **Birthright 1.5** offers tactical battles across 16 battlefields alongside automatic resolution. Choose up to four adventurers, manage equipment and prepared spells, and return with the items you recover. Seaward is a separate, newly authored voyage.
- **Presentation** includes Original and Relief map views, enhanced portraits, terrain and battle art.
- **Offline play** uses local saves and a one-time import from your copy of the game. By default the launcher checks the **Preview** channel and waits for you to start a download. It keeps an existing **Stable** preference. Change the channel or disable checks in **Options → Updates**.

Classic rules use seasonal declarations of war. Enhanced rules allow wars to continue across seasons. Faction access is a separate setting. For tactical combat and adventures, choose Birthright 1.5 when starting a campaign.

## Saves and recovery

Manual saves and autosaves have independent backups. If the latest copy fails validation, the game tries the previous copy in that slot and tells you when recovery succeeds. A backup may be only one checkpoint behind. Keep your own copies for longer rollbacks.

Legacy retains the current and previous seasons and pending messages. Birthright 1.5 resumes from a seasonal checkpoint. Full replay from the first turn is off by default.

## Beta status and plans

AI decisions can be uneven and some turns take longer than others. Dungeon art and recordings come from your disc. The two campaign rulesets use different maps and saves. See [known issues](KNOWN_ISSUES.md) and the [roadmap](ROADMAP.md).

**Save game compatibility between beta releases is not guaranteed. Stable save game compatibility is planned from version 1.0 onward.**

## Help test the game

Try a favorite domain or an unfamiliar start. If a treaty ends unexpectedly or a battle goes wrong, tell us how to reproduce it. Open an issue with the version, campaign settings, steps and expected result. Please keep disc files and personal information out of reports.

For ideas, fixes and build instructions, see [Contributing](CONTRIBUTING.md) and [Building](BUILDING.md).

## License and credits

Copyright © 2026 Regency Engine contributors. The Regency Engine code, including its launcher, importer and build scripts, is available under the GNU General Public License, version 2 or any later version, without warranty. See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). The code license does not cover the original game, setting, trademarks or HD artwork.

The Windows build uses [FFmpeg](https://ffmpeg.org/) under the [LGPL 2.1 or later](https://opensource.org/license/lgpl-2-1) through Electron 45.8.2. The [release notes](RELEASE_NOTES.md#source-code) list the source archives for the engine and FFmpeg.

With gratitude to the creators of Birthright, the designers, artists, programmers and performers behind Sierra’s 1997 game, the community keeping Cerilia alive and the open-source maintainers whose work powers this engine.

Birthright HD is independent, unofficial and unmonetized. No endorsement by any rights holder is implied. Read the [project mission and disclaimer](DISCLAIMER.md).
