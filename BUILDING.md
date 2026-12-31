# Building Regency Engine 0.9-b3

Start with [RegencyEngine-0.9-b3-fixed-source.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/RegencyEngine-0.9-b3-fixed-source.zip). Verify downloads against the SHA-256 files on the [release page](https://github.com/haibai1337/regency-engine/releases/tag/0.9-b3). The player installation is covered in [Installation](INSTALLATION.md).

## Compile the software

Use Windows x64, Node.js 22.12 or newer in the 22.x series and npm. The reference build used Node.js 22.20.0 and npm 10.9.3. From the directory containing `package-lock.json` run

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

The build produces the Vite renderer and workers in `build/engine` and the launcher, preload bridge and local importer in `build/resources/app`. The test suite uses synthetic inputs. No disc, game installation or artwork is required for compilation. The compiler may leave original image URLs unresolved. The launcher serves those resources after import.

The build expects a fresh `build` directory. Move a previous build aside before rebuilding. `dependencies.local` records package names from the renderer and worker bundles. Start with a fresh file for a new inventory.

## Assemble a playable copy

Use the extracted **RegencyEngine-0.9-b3-fixed.zip** as a source of external data. Its HD.pack contains the Seaward face atlas and palace icon. The small update uses the same launcher and supplies those two images separately for the original 0.9-b3 pack only. Move any existing `build` directory aside. Replace the sample folder with the extracted folder containing `RegencyEngine.exe`.

```powershell
npm run desktop:portable -- "..\RegencyEngine-0.9-b3"
```

The script compiles the software, downloads the pinned Windows x64 Electron 45.8.2 runtime with Windows curl, verifies its SHA-256, extracts it using Windows tar and applies the executable resources. For a cached build, place the official `electron-v45.8.2-win32-x64.zip` in `.runtime` first. The same hash check applies.

The data inputs are `engine/runtime.json` (gameplay overlays and voice bindings), `enhancements/HD.pack` and `resources/app/icon.ico`. The player notices are copied as well. No executable or compiled JavaScript is taken from the portable release. The external data is version-specific and remains separate from the software license. The HD.pack revision includes the release version. Always use the Final Beta pack with this build. The Windows file and product version fields are 0.9.0.3. Reimport the disc after upgrading from Beta 2.

Run `build\RegencyEngine.exe`. A rebuilt copy uses the same Windows profile as the released application. Back up saves before testing changes.

## FFmpeg source

The portable application loads `ffmpeg.dll` from the folder next to `RegencyEngine.exe`. The DLL comes unchanged from the official [Electron 45.8.2 Windows x64 release](https://github.com/electron/electron/releases/tag/v45.8.2). The build above takes it from that runtime.

For the library source, download [FFmpeg-source-Electron-45.8.2-win32-x64.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip) from the same Regency Engine release. The archive is byte-identical to the one published with Beta 1, so its README still names 0.9-b1. All three betas use the same DLL (SHA-256 `267cb4e0f138e1461555f44030ee9a175fde05638ed9e106ca912bc3e4de4ad1`). Its `README.md` identifies the Chromium revision, Electron patches, Windows x64 configuration, upstream build tools and steps to build a replacement DLL. See `ffmpeg/COPYING.LGPLv2.1` for the license text.

## Source layout

- `packages/core` holds the simulation, commands, AI and persistence. `packages/world-data` adapts imported records.
- `packages/import-tools` and `scripts/import-original-assets.ts` decode player-supplied media. The launcher invokes the worker with `--local` and a fresh destination.
- `apps/game`, `packages/rendering` and `packages/ui` provide the interface, world map, battles and adventures.
- `apps/desktop` contains the main process, setup window, preload bridge, installation manager and HD.pack reader.
- `scripts/engine-plugin.ts` maps data imports to local requests. The matching `.json.d.ts` files supply types only. `scripts/build.mjs` assembles the application.

Use the desktop entry point for play. A standalone web server cannot provide activated content.
