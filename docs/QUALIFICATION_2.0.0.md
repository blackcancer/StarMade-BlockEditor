# BlockEditor 2.0.0 local qualification

The development series includes 1.2.0 (navigation and editing), 1.3.0 (recovery), 1.4.0 (image workflows), 1.5.0 (Workshop) and 2.0.0 (projects and migration). Only BlockEditor changed. The vendor manifest still pins Decoder 2.5.0 and StarMade-3D 1.4.0.

## Reproduction

Run `npm ci` with Node 22.16 or newer. Set `STARMADE_DIR` to a readable game installation and `CHROMIUM_PATH` to Chromium. Run `npm run release:check`. The command checks vendor provenance, API documentation, TypeScript, tooling assertions, coverage, production builds and browser workflows. The exact per-file coverage gate is `node scripts/check-coverage.mjs`. HTML reports are under `client/coverage` and `server/coverage`.

The browser recipe uses a disposable installation and compares source fingerprints. The desktop path exercises XML preservation, conflicts, custom overrides, Display rendering, native icons, favorites, compound search, keyboard edits, panel sizing, ZIP icons, batch editing, project export and conflict preview, and local draft recovery. Mobile paths exercise the French and English interface, modal focus and icon generation. Unit and API tests additionally cover ID exhaustion, malformed XML, rejected revisions, import choices, metadata, atlas restore requests and backup restoration.

## Local results on 12 December 2026

| Check | Result |
| --- | --- |
| Tooling | 6 tests passed |
| Server | 179 tests passed, 1,098/1,098 lines and 861/861 branches |
| Client | 312 tests passed, 1,831/1,831 lines and 1,298/1,298 branches |
| Blocking coverage check | 58 files, 100% lines and branches per file, zero missing or skipped |
| French Workshop | No horizontal overflow at widths 1,366, 1,080 and 390. The project dialog remains visible across the mobile breakpoint and opens from the compact menu. |

The final Chromium recipe passed with zero page errors, zero failed requests and identical source SHA-256 fingerprints before and after the run. The separate public smoke test loaded 1,516 definitions over verified HTTPS on port 8003 with no authentication, then opened the Workshop and Projects in French at all three viewport widths.

## Scope and limits

- Test on a copy. Anyone with access to a public preview can change its shared test data. Local drafts and named snapshots live in the current browser and are subject to its storage limits.
- A project snapshot captures custom XML and metadata. The live ZIP export can also include custom atlases. Icon sheets remain separate, and the icon ZIP contains newly rendered PNGs.
- The migration assistant remaps numeric slab, style and computer references. It does not interpret arbitrary extension payloads or install dependency packages. A library match is advisory. Review references and user artwork before applying changes.
- The Workshop checks explicit references and tile ranges. It does not certify mod compatibility with every game version. Chrome automation uses software WebGL. Performance on physical mobile devices and other GPUs has not been measured.
- These local development versions do not imply Git tags, publication or GitHub releases.
