# Third-party notices and license scope

## Regency Engine

Copyright © 2026 Regency Engine contributors.

The independently authored engine, renderer, launcher, importer, pack reader and build code are free software. You may redistribute and modify that code under the GNU General Public License as published by the Free Software Foundation, version 2 or, at your option, any later version (SPDX `GPL-2.0-or-later`). It comes without warranty, including implied warranties of merchantability and fitness for a particular purpose. See `LICENSE` in the source or `licenses/GPL-2.0.txt` in the portable distribution.

For the corresponding source, use [RegencyEngine-0.9-b3-fixed-source.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/RegencyEngine-0.9-b3-fixed-source.zip) in the same regency-engine release as the portable ZIP. It contains the launcher and importer sources, build scripts, dependency lock and BUILDING.md. A later branch may contain different code.

## Windows runtime

The portable package uses Electron 45.8.2 for Windows x64 with Regency Engine executable metadata and icon resources. The original Electron MIT notice is preserved in `licenses/LICENSE`. The accompanying `licenses/LICENSES.chromium.html` contains the upstream notices and license texts for Chromium and its components, including Node.js, V8, ICU, FFmpeg, DirectX Shader Compiler, SwiftShader and Vulkan components. Their individual terms continue to apply. Keep both files with the runtime. [Corresponding FFmpeg sources](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip) accompany the unchanged `ffmpeg.dll` under LGPL 2.1 or later.

The build script identifies the official Electron archive and its SHA-256. For upstream source and dependency revisions, consult the [Electron source tree](https://github.com/electron/electron) at the matching version and its DEPS file.

## Bundled JavaScript

The accompanying `DEPENDENCIES.txt` (under `licenses` in the ZIP) preserves notices for these components. Versions are pinned in `package-lock.json`.

| Components | License |
| --- | --- |
| React 19.3.1, React DOM 19.3.1, scheduler 0.28.0 | MIT |
| PixiJS 8.22.0, @pixi/colord 2.9.6, eventemitter3 5.0.4, ismobilejs 1.1.1, parse-svg-path 0.2.0 | MIT |
| three.js 0.187.0, Zod 4.6.7 | MIT |
| earcut 3.2.4 | ISC |
| tiny-lru 11.4.7 | BSD-3-Clause |
| Vite 8.3.4 and Rolldown 1.2.14 runtime helpers | MIT |

The @pixi/colord package declares MIT and identifies Vlad Shilov. Its published package omits a separate license file. The attribution follows the [published third-party notice for @pixi/colord](https://downloads.mysql.com/docs/licenses/mysql-shell-9.5-com-en.pdf#page=39). Development tools are installed separately by npm under their own licenses.

## Game and presentation

Birthright, The Gorgon’s Alliance, associated names, characters, setting, artwork, recordings and original software belong to their respective rights holders. Players must supply their own legally obtained original game. No rights in these materials are granted by the engine license.

HD.pack, branding, icons, presentation assets and game-specific data in the portable distribution are outside the grant for engine code. Inclusion does not establish a right to reuse them. See the project disclaimer for the fan project’s mission and independence.
