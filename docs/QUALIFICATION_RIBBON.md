# BlockEditor command ribbon qualification

Local development build, 12 December 2026. The reference was the NPC Creator 3.0.0 development interface. The ribbon uses BlockEditor commands and locally exported VectorCraft SVGs. Decoder, StarMade-3D and NPC Creator are unchanged.

## Reproduction

Use Node.js 22.16 or later and install dependencies with `npm ci`. Set `STARMADE_DIR` to a readable installation and `CHROMIUM_PATH` to a Chromium executable. Run `npm run release:check`. The browser recipe works on a temporary copy. Coverage reports are in `server/coverage` and `client/coverage`. Run `node scripts/check-coverage.mjs` to repeat the blocking per-file checks.

| Check | Result |
| --- | --- |
| Tooling | 6 tests passed |
| Server | 179 tests passed, 1,098/1,098 lines and 861/861 branches |
| Client | 318 tests passed, 1,914/1,914 lines and 1,356/1,356 branches |
| Coverage gate | 60 production files, 100% lines and branches per file, zero missing or skipped |

## Browser checks

The desktop recipe checks eight tabs, arrow keys, folding and reopening, search focus, preview layout, camera reset and F1. The English and French mobile paths exercise project access, atlas slots and icon selection at 390 × 844. A landscape assertion at 844 × 390 verifies that scrolling exposes the entire name field.

Viewport checks use Chromium. Physical devices, mobile Safari and Firefox remain unverified.

The full Chromium recipe passed with unchanged source fingerprints, no page errors and no failed requests. A separate HTTPS check loaded 1,516 blocks, decoded the command images and checked all eight tabs in six languages at 1366 × 768, 1080 × 720, 320 × 640 and 844 × 390. The ribbon stayed within its container in all 192 combinations. The mobile tab and command rows scroll independently.
