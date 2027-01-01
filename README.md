# Regency Engine

An open-source engine for *Birthright: The Gorgon's Alliance* (1997). The standard Birthright 1.5 campaign spans **224 provinces**, including Mieres and Kiergard.

**0.9-b3.4 · Beta 3 Patch 4**  |  Windows 10/11 x64  |  Portable ZIP  |  GPL-2.0-or-later

All **17 realm spells** in Birthright 1.5 now come to life on the **Relief map**. Watch Warding trace a province border, Raze tear down a castle wall and Alchemy turn molten metal into gold.

## [Download Regency Engine 0.9-b3.4 for Windows x64](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4.zip)

**Already playing Patch 1, 2 or 3?** Open **Settings → Updates** at the main menu, choose **Preview** and click **Check for updates**. Choose **Update and restart**. The launcher shows **Engine 0.9-b3.4** and **HD 0.9-b3.1** after the update.

The [full ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4.zip) includes the Windows runtime, HD artwork and all four patches. [Full ZIP SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4.zip.sha256)

For a manual upgrade from any Beta 3 installation, use the [cumulative Patch 4 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-patch.zip) · [Patch SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-patch.zip.sha256).

[Install and play](INSTALLATION.md) · [Release notes](RELEASE_NOTES.md) · [Patch 4 on GitHub](https://github.com/haibai1337/regency-engine/releases/tag/0.9-b3.4) · [All releases](https://github.com/haibai1337/regency-engine/releases) · [Known issues](KNOWN_ISSUES.md) · [Build from source](BUILDING.md)

**Back up your saves before updating.** Copy `%LOCALAPPDATA%\RegencyEngine\saves`, including `.previous` files. If you are upgrading from Patch 2 or earlier, start a new Birthright 1.5 campaign for fog of war from the opening turn. Keep your existing Beta 3 disc import.

## What’s new in Patch 4

- **Realm spell effects.** Bless Army follows your troops as they march. Honest Dealing leaves a seal over the province. Dispel breaks it. Switch to Original for the classic map presentation.
- **Adventure News.** After the opening Council, read the Wizard’s original reports for discovered sites. Open Adventure News from the Council or follow the link in the Wizard’s briefing. The newest story opens first. Adventures must be enabled.
- **Regency bidding.** On 13 Court actions, you can respond to opposition by raising your bid or choosing **Roll Anyway**. A higher bid gives other domains another chance to respond. You can save and resume a pending exchange.
- **Engaged armies.** When two eligible armies of your domain meet in a contested province, you can merge them before battle or keep them separate. An isolated officer can join a friendly force.
- **Options.** Campaign setup, rules, events, map, audio and system settings now share one panel. From the main menu, open **Settings → System** to manage updates or clear the Relief map cache.

See [all changes](CHANGELOG.md) for previous releases.

## Getting started

You need your own legally obtained copy of the original PC game. Final Beta supports the BIRTHV10 disc layout as a BIN, a single-track BIN/CUE pair or a compatible ISO.

1. Close the game. Extract the **full ZIP** to a new writable folder. For the **manual patch**, copy everything inside the extracted `RegencyEngine-0.9-b3.4-patch` folder into your Beta 3 folder beside `RegencyEngine.exe`. Merge folders and replace matching files.
2. Run `RegencyEngine.exe`. New players should select their game image and choose **Import & Continue**. Players upgrading from Beta 2 or earlier need to reimport via **Repair game files**. A complete Beta 3 import still works.

The Windows executable is unsigned and Windows may show a warning. See the [installation guide](INSTALLATION.md) for disk space, verification and repair. [Earlier releases](https://github.com/haibai1337/regency-engine/releases) remain available for older campaigns.

## A return to Anuire

The borders of your realm tell only part of the story. A rival guild can profit from your richest province, a temple can sway your subjects, and a wizard can draw power from lands far beyond their own. Choose a regent and decide where to spend your gold, influence and time.

Regency Engine runs **Birthright HD**. This free, unofficial fan project aims to keep the 1997 game playable, introduce new players to Birthright and give longtime fans a reason to return to the setting and its official publications.

## What you can play in the Final Beta

- **Birthright 1.5** has 224 provinces, 60 domains and 125 regent records. Choose from 20 rulers in Classic or 34 landed domains in Unrestricted. Mieres adds eight provinces and Kiergard adds ten to the **Legacy** map of 206 provinces, 51 domains and 116 regent records.
- **Realm management** brings together holdings, taxation, trade, diplomacy, warfare and realm magic. Strategic AI runs the other domains. Manage your characters and choose who will take the field.
- **Birthright 1.5** offers tactical battles across 16 battlefields alongside automatic resolution. Choose up to four adventurers, manage equipment and prepared spells, and return with the items you recover. Seaward is a separate, newly authored voyage.
- **Presentation** includes Original and Relief map views, enhanced portraits, terrain and battle art.
- **Offline play** uses local saves and a one-time import from your copy of the game. By default the launcher checks the **Preview** channel and waits for you to start a download. It keeps an existing **Stable** preference. Change the channel or disable checks in **Settings → System**.

Classic rules use seasonal declarations of war. Enhanced rules allow wars to continue across seasons. Faction access is a separate setting. For tactical combat and adventures, choose Birthright 1.5 when starting a campaign.

## Saves and recovery

Manual saves and autosaves have independent backups. If the latest copy fails validation, the game tries the previous copy in that slot and tells you when recovery succeeds. A backup may be only one checkpoint behind. Keep your own copies for longer rollbacks.

Legacy retains the current and previous seasons and pending messages. Birthright 1.5 resumes from a seasonal checkpoint. Full replay from the first turn is off by default.

## Beta status and plans

AI decisions can be uneven and some turns take longer than others. Dungeon art and recordings come from your disc. The two campaign rulesets use different maps and saves. See [known issues](KNOWN_ISSUES.md) and the [roadmap](ROADMAP.md).

**Save game compatibility between beta releases is not guaranteed. Stable save game compatibility is planned from version 1.0 onward.**

## Help test the game

Try a favorite domain or an unfamiliar start. If a treaty ends unexpectedly or a battle goes wrong, tell us how to reproduce it. Open an issue with the engine and HD versions, campaign settings, steps and expected result. Please keep disc files and personal information out of reports.

For ideas, fixes and build instructions, see [Contributing](CONTRIBUTING.md) and [Building](BUILDING.md).

## License and credits

Copyright © 2026–2027 Regency Engine contributors. The Regency Engine code, including its launcher, importer and build scripts, is available under the GNU General Public License, version 2 or any later version, without warranty. See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). The code license does not cover the original game, setting, trademarks or HD artwork.

The Windows build uses [FFmpeg](https://ffmpeg.org/) under the [LGPL 2.1 or later](https://opensource.org/license/lgpl-2-1) through Electron 45.8.2. The [release notes](RELEASE_NOTES.md#source-code) list the source archives for the engine and FFmpeg.

With gratitude to the creators of Birthright, the designers, artists, programmers and performers behind Sierra’s 1997 game, the community keeping Cerilia alive and the open-source maintainers whose work powers this engine.

Birthright HD is independent, unofficial and unmonetized. No endorsement by any rights holder is implied. Read the [project mission and disclaimer](DISCLAIMER.md).
