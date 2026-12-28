**To play, download [RegencyEngine-0.9-b2.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b2/RegencyEngine-0.9-b2.zip).** It includes the Windows x64 application and HD.pack. You also need your own legally obtained copy of *Birthright: The Gorgon's Alliance* (1997) for PC.

**Returning from Beta 1?** Back up `%LOCALAPPDATA%\RegencyEngine\saves` before starting Beta 2. Extract into a fresh folder and start a new campaign. Both builds use the same Windows profile. Save compatibility between betas is not guaranteed.

## What's new in Beta 2

- **Legacy** brings 14 actions together beside the map. Review your seasonal budget, inspect a province or army, check a march price and see the result of an order in the same window.
- **Birthright 1.5** makes selected Maintenance tabs and unavailable orders easier to distinguish. Revised action screens and character controls share the same visual cues.
- **Turn processing** reuses financial forecasts and validated campaign data. Workers batch NPC decisions and transfer less state between turns.
- **Saves** use compression and separate manual and automatic slots. Each can recover its previous copy if the latest one is unreadable. Legacy keeps recent history. Birthright 1.5 resumes from seasonal Court and Regency checkpoints with ongoing commitments and random state intact. Full replay from turn one is off by default.

## Installation

1. On Windows 10 or 11 x64, extract the entire ZIP and run `RegencyEngine.exe`. The app is unsigned. Allow about 1.6 GB beyond the ZIP and original image, plus space for saves and cache.
2. On first use, select a BIRTHV10 BIN, its single-track CUE or a compatible ISO. Choose **Import & Continue**. You can play offline after import.
3. Choose **Birthright HD · Legacy** for the revised strategic interface or **Birthright 1.5** for tactical battles and three playable adventures.

Long campaigns still need testing. Turn times vary, and adventure artwork and game balance remain in development. See [installation and checksums](https://github.com/haibai1337/regency-engine/blob/0.9-b2/INSTALLATION.md) and [known issues](https://github.com/haibai1337/regency-engine/blob/0.9-b2/KNOWN_ISSUES.md).

## Source code

- [RegencyEngine-0.9-b2-source.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b2/RegencyEngine-0.9-b2-source.zip) contains the tagged engine, launcher, importer and build scripts under GPL-2.0-or-later. See [Building](https://github.com/haibai1337/regency-engine/blob/0.9-b2/BUILDING.md).
- [FFmpeg-source-Electron-45.8.2-win32-x64.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b2/FFmpeg-source-Electron-45.8.2-win32-x64.zip) provides sources, patches, configuration and LGPL 2.1 or later terms for the unchanged Electron 45.8.2 FFmpeg DLL.

Each ZIP has a matching `.sha256` file. Birthright HD is a free, unofficial fan project. The code license excludes original game content and HD art.
