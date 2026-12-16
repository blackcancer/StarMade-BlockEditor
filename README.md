# StarMade Block Editor 2.2.0

![StarMade BlockEditor](docs/blockeditor.png)

A StarMade block editor using **StarMade-Decoder 2.5.4** for definitions and **StarMade-3D 1.5.0** for native rendering. The interface is available in English, French, German, Spanish, Russian and Japanese.

All six languages share a tested set of translations, including error messages, rendering warnings and mobile controls.

## Packaged editor

Get [the GitHub Packages build](https://github.com/blackcancer/StarMade-BlockEditor/pkgs/npm/starmade-blockeditor) or download the [2.2.0 release](https://github.com/blackcancer/StarMade-BlockEditor/releases/tag/v2.2.0) and verify the archive against SHA256SUMS. With Node.js 24 or newer, run the following commands in a writable directory containing the downloaded npm archive.

```bash
npm install ./starmade-blockeditor-2.2.0.tgz
npx --no-install starmade-blockeditor
```

Open [the local editor](http://127.0.0.1:3847) and select your StarMade installation. Keep using the same working directory to retain settings. See [distribution and verification](docs/DISTRIBUTION.md) for registry names and the source ZIP.

## Getting started from source

Node.js 24 is the default for development and CI. If you use nvm, run `nvm install` and `nvm use` in the repository root. After upgrading an existing checkout, run `npm ci` and `npm run build` before restarting. The first launch rebuilds the vanilla catalogue cache for Decoder 2.5.4.

Requirements: **Node.js 24 or newer**, npm, a WebGL2 browser and a local StarMade installation containing its shaders and textures.

```bash
npm ci
npm run build
npm start
```

Open `http://localhost:3847`. The `./start.sh` and `start.bat` scripts install missing dependencies, build the application and open this address. Use `--rebuild` after an update. To choose another local port:

```bash
PORT=8003 ./start.sh --rebuild
```

On Windows: `set PORT=8003`, then `start.bat --rebuild`. The server listens on the local interface. Settings are stored in `SMToolConfig.json` in the working directory.

BlockEditor keeps one disposable `.blockeditor-vanilla.cache` beside the settings file to speed up restarts. It contains installation-derived data. Keep it local and out of release archives. You may delete it with the editor stopped. The editor rebuilds it after changes to the vanilla XML or type mappings. Custom definitions always come from the selected installation.

The installation must contain `data/config/BlockConfig.xml` and `BlockTypes.properties`. Custom files are not required on first launch. Windows paths are recognized under WSL.

## Phones and tablets

On narrow screens, the **Blocks**, **Preview** and **Properties** tabs provide access to the three panels. Your draft is preserved when switching panels. The preview supports touch controls, and settings remain accessible in the header. Image pickers scroll within their own dialogs.

Open the sliders menu for language, texture settings, density and text size. On a short mobile screen the ribbon starts folded. Tap a tab to show the commands. This temporary choice leaves the portrait setting intact. The Properties footer scrolls with the form on short screens so the keyboard can leave room for editing.

## Command ribbon

Choose **File** for projects, ZIP exchange, saving, recovery and reloading. **Edit** covers draft history, duplication, deletion and bulk edits. **Blocks** includes search, filters, favorites and comparison. **Textures** opens the atlas and face controls. **Icons** groups selection, generation, import, restoration and ZIP export. **View** controls the camera, orientation, lighting and preview layout. **Tools** includes diagnostics, references and migration. **Help** includes the guide, shortcuts and version information.

Use the arrow keys while a ribbon tab has focus. Press F1 for the guide. The chevron collapses the commands and remembers the setting locally. Choose a tab to expand them again. On phones, swipe the tabs and commands horizontally. Commands switch to the relevant panel when needed. In landscape, scroll the Properties panel to reach its fields and save controls.

Use the pin to select commands for quick access across tabs. Double-click a tab to collapse the commands. Density, text size, pins, catalogue layout, folded sections and viewer preferences use browser storage when available.

## Integrated guide

Starting with 2.0.1, press **F1** or choose **Help → User guide**. Browse 26 workflows, the live ribbon command list, the field reference and troubleshooting. Examples explain how StarMade handles collision, activation, crafting, references and lighting within the relevant workflow. The field index includes known XML keys and extensions present in the current draft. Unknown extensions are identified by key without guessing their behavior. Search across the titles, instructions and destination tabs. For example, enter `PNG orthographic` to find icon generation. The table of contents groups results by section. Select a chapter or use **Previous** and **Next** to read the matching topics. Clear the query to restore the full index. On phones, tap **Contents** to switch between the index and the current chapter. F1 opens a related guide when focus is on a supported editor control. The 27 screenshots per language show numbered controls with matching captions. Select an image to open its full-size version.

**Open tab** closes the guide, expands the ribbon and focuses the requested tab. The guide never executes the command or saves the current draft. Use **Close** or Escape to return to the editor. The search stays visible while you scroll on a phone.

## Workspace

Use the star to favorite a block and the starred list to filter by favorites for the current installation. Right-click a card to preview it or change its favorite status. Switch between list and grid, group by inventory category (shape if unspecified), and remove individual filters using the chips above the results. The arrows revisit recent selections. Combine search words with numeric comparisons such as `mass>0.5 style:3 texture:6`. Supported fields are `id`, `icon`, `texture`, `style`, `price`, `mass` and `hp`. Use `:` for equality. Drag desktop dividers or focus one and press an arrow key. Double-click to reset its width.

Duplicate writes an independent copy of the saved definition. It retains all resource references. Save or revert your draft first. Use Ctrl/Cmd+S to save, Ctrl/Cmd+Z to undo and Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z to redo. Text fields keep native undo. History covers the last 100 draft edits and resets on selection or save. It does not undo file or image operations.

## Property navigation

Use the section selector to jump to General, Appearance, Physics, Gameplay, Crafting, Relations or Advanced. Search narrows the visible sections by translated label or XML key. Expand or collapse sections using their headings. The property groups present depend on the block.

Changed sections show a restore button for each changed property. The button displays the saved value. Use the comparison button beside the section selector to include original values for vanilla overrides. Restoring a value edits only the draft. Arrays and nested XML properties are restored as a unit. Image writes are separate and require the dedicated image restore controls.

## Editing and saving

Vanilla definitions remain intact: **Save to Custom** creates or updates an override in `customBlockConfig`. Deleting that override immediately reveals the vanilla definition again. StarMade-Decoder preserves unknown block XML attributes and structures when known fields are updated.

Each write backs up the previous bytes (`.backup-*`) and replaces the file by renaming a local temporary file. A catalogue revision protects against concurrent changes. Open **Recovery** below the block list to review changes, compare a selected block to vanilla, recover local drafts or restore an entire custom XML backup. Drafts are stored per installation in browser storage when available. They stay local to the browser profile and may contain private content. Revert clears the current draft. Navigation retains a recovery copy. After a conflict, reload and use **Restore · Draft** to apply your changed fields over the current definition. Review the differences and choose the saved value for any field before saving. Nested fields are compared as a unit. Switching blocks or installations and closing the page protect unsaved drafts.

Importing a texture or icon writes an image immediately, independently of saving the block definition. An icon may be shared by several blocks. **Restore original icon** restores only the selected slot from its original backup.

## Projects

In **Workshop → Projects**, name a project, set the author, version and comma-separated dependency names. Save a browser-local snapshot of the installed custom XML. Open any snapshot to preview merging it into the current catalogue. Use **XML ↓** beside it to download that snapshot and its metadata as a ZIP without images. Dependency warnings compare names with local snapshots only. Local installations can be switched by path. Public previews keep their installation locked.

**Export ZIP** packages the current saved custom definitions, metadata and any available custom diffuse and normal maps at 64, 128 and 256. The ZIP does not contain game assets, icon sheets, the in-memory draft or the local library. Use the separate PNG batch for icons. Only share content you are allowed to distribute.

Import a BlockEditor ZIP or custom XML. Preview changes under the current installation's type mapping. Choose to keep existing definitions, replace conflicting IDs or allocate new IDs. Reassignment updates slab, style and computer references. Other XML references require manual review, especially when migrating between game versions. An unresolved symbolic ID must be mapped before import. Applying a merge keeps unrelated custom blocks and creates a backup of an existing XML file. Each imported atlas is applied separately, with confirmation. ZIP files and expanded contents are limited to 128 MiB. Project XML must fit the JSON API request limit.

## Workshop

Open **Workshop** from the header. On phones, use the cube button beside the settings sliders. Filter by ID, XML type or name. Select two saved blocks to compare differing fields, or export the selection as CSV (all rows if empty). Diagnostics check explicit style, slab and computer references and reserved or out-of-range tile IDs. They do not inspect image pixels or simulate the game. Batch edit previews fixed values or percentage changes for HP, mass, volume, price and armor. HP and prices are rounded. Confirming writes the complete selection to the custom file in one revision-checked operation, including overrides for selected vanilla blocks.

When a reference is missing, choose **Identify retired blocks** in Diagnostics. BlockEditor reads the optional `data/config/BACKUP/BlockConfig.xml` on demand. A name appears only for a matching historical type in the installed ID mapping. Unresolved IDs stay visible. The lookup never restores a block or changes the editable catalogue.

## Image workflows

The floating camera controls reset the view, toggle the floor, cycle through four backgrounds and enter full screen. The orientation cube follows the camera. Click an axis to view that side without rotating the block. The bottom view switches off the floor to keep the underside visible. Open the warning counter for asset diagnostics.

The six texture previews use the native texture sheets and current block orientation. Hover or focus a tile to outline the corresponding surface of an encoded shape. Double-click an encoded face in the preview to edit its texture, or use **All faces**. LOD models use the face controls. The custom tile importer and icon panel suggest slots without known catalogue references. Check the image before writing. Unreferenced slots can still contain artwork, including references outside this catalogue. PNG links download the generated preview. **Custom icons (ZIP)** renders saved custom blocks in orientation zero and their active state, without writing to game files.

## Rendering and icon generation

Rendering uses StarMade-3D's native geometry, orientations, shaders, lighting and LOD models. Style 6 is **Normal, 24 orientations**. Active/inactive states, slab thicknesses, animated textures and normal maps follow the native data. The editor loads resources from the selected installation; proprietary game resources are not distributed.

Display Module (479) includes the native animated scanline screen and Monda text pass on all six orientations, in addition to its physical cube. The preview uses the sample text “Display”: this block-definition editor does not load entity text or simulate live ship values. The screen and font are loaded from `data/image-resource/screen-gui-blue.png` and `data/font/Monda-Regular.ttf` in the selected installation. Missing resources produce a visible rendering error. The same screen/text layer is included in generated icons.

In the block properties, **Generate from block** creates a transparent **64 × 64 pixel** PNG preview. The orthographic camera matches the angle and margins of existing cube icons: a centered cube with a 48 × 48 pixel footprint. The orientation and active state selected in the viewer are retained; the grid and selection highlight are excluded from the image. **Apply icon** writes the displayed slot. **Cancel** discards the preview. The interactive view is restored after export.

The texture picker displays 8 pages of 256 tiles: vanilla pages 0–3, reserved pages 4–6, and custom page 7 (IDs 1792–2047). Native layers are loaded separately for 3D rendering. TGA normal maps retain their material channels; a custom RGB file without an alpha channel receives zero alpha, with a warning in the preview.

## Development and qualification

```bash
npm run dev             # Vite :5174, local API :3847
npm run validate        # provenance, documentation, types, tests, coverage and build
npm audit               # direct and transitive dependencies
```

Coverage blocks delivery if **any executable file** in `client/src` or `server/src` fails to reach exactly **100% lines and branches**. Entry points are included. The independent gate rejects coverage ignore directives and files missing from the reports. HTML and JSON reports are available in `client/coverage` and `server/coverage`.

The release acceptance check uses a **temporary copy** of the game data, tests browser behavior and saves, then verifies that the source remains unchanged:

```bash
STARMADE_DIR=/path/to/StarMade CHROMIUM_PATH=/path/to/chromium npm run release:check
```

A missing installation fails this check; partial validation is not reported as complete. Shaders are compiled in a real WebGL2 context. Rendering has also been qualified with Chromium/SwiftShader; hardware GPU performance depends on the host machine.

## StarMade dependencies

Verified SDK release archives are included in `vendor/`, without symlinks to neighboring repositories. `vendor/manifest.json` records versions, source commits and SHA-256 hashes; `npm run vendor:check` verifies the archives. The lockfile provides reproducible installation with `npm ci`.

- StarMade-Decoder: commit `c9f44ecddb88b0ecd0bf7f3b1ba423de7c2e917d` (2.5.4).
- StarMade-3D: commit `0352bac0469db628927fc18efb8a97101e000205` (1.5.0).

## Remote preview

An HTTPS proxy can expose the local server. `EDITOR_PUBLIC_ORIGIN` defines the allowed origin, and `EDITOR_FIXED_STARMADE_DIR` confines the editor to its test copy. The requested preview is directly accessible at **https://initsysrev.net:8003/**, without a token or login. The proxy preserves the Host header. See the [preview configuration](docs/PREVIEW_DEPLOYMENT.md).

Release results and limitations are documented in the [1.1.2 qualification report](docs/QUALIFICATION_1.1.2.md) and the historical [1.1.0 report](docs/QUALIFICATION_1.1.0.md). The initial audit is retained in [AUDIT_INTEGRATION_2026-09-23.md](docs/AUDIT_INTEGRATION_2026-09-23.md). The [historical English user guide](docs/guide_en.md) describes the 1.0 interface; the saving, rendering and export behavior described on this page is authoritative for version 1.1.

## License

BlockEditor is available under the [MIT License](LICENSE). Copyright (c) 2026 InitSysRev.

Third-party components retain their own licenses. The editor uses game assets from your local StarMade installation. This license does not cover those assets.
