# BlockEditor workspace qualification

## Scope

Local development on 12 December 2026. All changes are in BlockEditor. The renderer and decoder packages are unchanged. The six dictionaries cover the new interface. Nine SVGs were exported locally with VectorCraft in safe mode.

## Reproduction

Use Node.js 22.16 or later. Run `npm ci`, set `STARMADE_DIR` to an installed game and `CHROMIUM_PATH` to a Chromium executable, then run `npm run release:check`. The browser recipe works on a disposable copy. The blocking gate in `node scripts/check-coverage.mjs` reads the reports under `client/coverage` and `server/coverage`. It requires all production files and exact line and branch coverage per file.

## Regression checks

- Change text size and density, pin a command, change tabs and collapse the ribbon. Rotate from desktop to phone width during a project merge preview. Preserve the same dialog and selection.
- Navigate to a section, search by property name, fold and reopen a section. Restore one field while retaining other edits. Compare a custom override to vanilla and handle a missing original.
- Exercise grid mode, grouping, favorites, chips, right-click actions, draft indicators and highlighted search results. Keep the existing discard confirmation.
- Check the six preview textures, focus and hover outlines, camera alignment, floor visibility and full-screen fallback. Preserve Display rendering, generated icon pixels and source file fingerprints.
- Verify French and English phone flows at 390 × 844. At 844 × 390, verify temporary ribbon folding and full visibility of the name field after scrolling.

## Limits

Mobile checks use Chromium viewports and a simulated visual viewport for keyboard resizing. Physical touch devices, native mobile keyboards, Safari and Firefox remain unverified. Outlines require encoded face metadata. Nested values are restored per XML property. Numeric fields retain game units, with explicit credits and a percentage readout for the armor factor.

## Local results

| Check | Result |
| --- | --- |
| Tooling | 6 tests passed |
| Server | 179 tests passed, 1,098/1,098 lines and 861/861 branches |
| Client | 328 tests passed, 2,127/2,127 lines and 1,482/1,482 branches |
| Coverage gate | 61 production files, 100% lines and branches per file, zero missing or skipped |
| Chromium | Full recipe passed, no page errors or failed requests, identical source SHA-256 fingerprints |
| French layout | No visible panel overflow at widths 1,366, 1,080, 844, 390 and 320 px |
| HTTPS preview | 1,516 definitions, saved density and text size after reload, eight tabs in six languages at four widths (192 combinations), zero page or HTTP errors |

## Logo verification, 12 December 2026

The desktop and compact signatures and square monogram are local VectorCraft SVG exports with outlined lettering. The browser check decodes each header variant and verifies the favicon response. Separate Chromium checks against the isolated build and public HTTPS preview verified image decoding and header fit at 320, 390, 1,024, 1,025 and 1,366 CSS pixels. The desktop header measured 57 px high and the compact header 53 px.

The blocking gate covered 61 production files. All 513 tests passed with 100% line and branch coverage per file. The client covered 2,127 lines and 1,484 branches, and the server covered 1,098 lines and 861 branches.

The quick access pin was redrawn with a centered vertical stem. Chromium decoded the public SVG and opened and closed the quick access menu at all five widths.
