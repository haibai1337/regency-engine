# Regency Engine 0.9-b3.1 — Beta 3 Patch 1

**Start a new Birthright 1.5 campaign.** The new map has 224 provinces. Legacy retains its 206-province map.

## Windows 10 and 11 x64 downloads

Close the game. Back up the entire `%LOCALAPPDATA%\RegencyEngine\saves` directory, including `.previous` files. All beta versions share these slots.

- **[Download the full 0.9-b3.1 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1.zip)** · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1.zip.sha256). Extract into a fresh folder. This package includes Patch 1, the Windows runtime and HD artwork.
- **[Download the small Patch 1 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1-patch.zip)** · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1-patch.zip.sha256). Choose this instead if you already have Beta 3, original or fixed. Extract the archive and copy everything inside `RegencyEngine-0.9-b3.1-patch` into the folder containing `RegencyEngine.exe`. Merge folders and replace matching files. Keep the existing `enhancements\HD.pack`.

Run `RegencyEngine.exe`. An existing Beta 3 import still works. For a first import, select your legally obtained BIRTHV10 image and choose **Import & Continue**. For data imported in Beta 2 or earlier, choose **Repair game files** and reimport to install the additional expeditions. See [Installation](https://github.com/haibai1337/regency-engine/blob/0.9-b3.1/INSTALLATION.md) for checksums and recovery.

## What changed

- **Kiergard** joins both faction lists in Birthright 1.5. Govern ten provinces as a vassal of the Gorgon.
- **Character screens** have new artwork and layouts for status, inventory and spellbooks. The Council, Maintenance, funding and diplomacy screens also have interface changes.
- **Auto battles** in Birthright 1.5 use a reconstruction of Sierra's duel system for both regular troops and officers. It also applies when you choose Auto on a tactical offer. An isolated officer can fight even without a regiment. Ordinary officers can die in a duel.
- **Retreat** still matters for the Gorgon and Rhuobhe. They survive Auto duels, but a defeated ruler without a refuge dies. A surviving officer can withdraw even after the last soldier falls. Rhuobhe needs a local escape route. Only the Gorgon can teleport to another safe province owned by Gorgon's Crown after local routes fail. Neither ruler automatically respawns. In a played tactical battle, losing all personal HP can still kill an officer.
- **Allow diplomacy with the Gorgon** in Advanced options starts off. It controls new negotiations in both directions for players and AI. Change it in Options → Campaign Access. Existing treaties, starting vassals, declarations of war and the Gorgon Plot have separate rules.
- **Updates** are checked on the welcome screen before the first import, or at the main menu for an existing installation. Beta and release candidate builds default to **Preview**, stable releases to **Stable**. A saved choice in **Options → Updates** takes precedence. Downloads require a click by default. Import and play work offline. Patch 1 separates the engine version from HD pack compatibility and retains the Beta 3 Windows runtime.

The Windows executable is unsigned. Clean Windows 10 and 11 qualification is pending. Large battles and late turns can be slow. Please report reproducible problems with your settings and steps, keeping game files and personal information private.

## Source code

- [RegencyEngine-0.9-b3.1-source.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1-source.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.1/RegencyEngine-0.9-b3.1-source.zip.sha256). Corresponding engine, launcher and updater source under GPL-2.0-or-later.
- [FFmpeg-source-Electron-45.8.2-win32-x64.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip.sha256) (LGPL 2.1 or later, unchanged DLL and sources)

The engine license excludes game data, trademarks and HD artwork. See BUILDING.md and THIRD_PARTY_NOTICES.md in the source ZIP. This free, unofficial project has no affiliation with the original rights holders.
