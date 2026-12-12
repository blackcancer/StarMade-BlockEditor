# Integrated guide maintenance

The F1 manual reads the active locale and the mounted ribbon. Workflow articles include StarMade behavior next to the relevant editor controls. The command index preserves each tab's separate import action. The field index uses the editor's typed fields, flags, option tables, XML groups and keys from the current draft. Unknown extension keys receive a generic explanation. The troubleshooting index reuses localized errors and warnings.

## Examples and limits

The examples were checked against the local StarMade installation on 12 December 2026. Inspect the entries by type in data/config/BlockConfig.xml if game data changes.

- GLASS and GLASS_WEDGE have Physical and Transparency enabled. They share tile 49, differ in BlockStyle (0 and 1) and differ in InRecipe. A visually similar variant can require different acquisition steps.
- WHITE_LIGHT has LightSource and HasActivationTexture enabled. ACTIVATION_MODULE and BUTTON both use LogicBlock. Only the latter sets LogicBlockButton. See the community wiki on [activation modules](https://starmadepedia.net/wiki/Activation_Module) and [logic signals](https://starmadepedia.net/wiki/Logic_Signals).
- GREY_HULL has mass 0.05 in this installation. The guide uses the value for an arithmetic example. Modded definitions can differ.
- DISPLAY_MODULE displays sample text. The preview renders appearance. Test logic links, movement, collision, economy, chamber upgrades and manufacturing in the game.

## Refreshing the illustrations

Run from the root with Node.js 22.16 or later and Chromium.

```bash
npm ci
npm run build
CHROMIUM_PATH=/path/to/chromium npm run help:capture
npm run build
```

The capture script intercepts browser requests and uses a synthetic catalogue. It never needs a game directory or live service. Each capture includes two markers positioned from the actual control bounds. Their captions come from the same translation dictionaries as the controls. Review the crops and marker alignment after layout changes. The guide loads only the requested language's images.

Run the release recipe in the README. Browser checks load all six sets, decode 27 different PNGs per locale, verify caption counts and check the narrow layout. Unit tests check the command list, all fixture fields and the XML property groups. Keep capture names, captions and workflow topics aligned when adding controls.
