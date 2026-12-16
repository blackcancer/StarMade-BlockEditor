# BlockEditor catalogue performance

## BlockEditor 2.2.0 candidate

Linux, Node 24.24.0, 1,515 vanilla blocks. The baseline was 2.1.0 at `88b66bc`. Five fresh processes per condition returned identical full HTTP catalogue content (SHA-256 `f75c63cad387e1ae15b29b791fbb4d4398eab4c22e8fe8b77422d07f7eafd0f0`). Times below are medians, in milliseconds.

| Condition | Warm-up | Through first parsed HTTP catalogue |
| --- | ---: | ---: |
| 2.1.0 without cache | 1,995 | 2,208 |
| 2.2.0 without cache | 1,957 | 2,144 |
| 2.2.0 after restart | 105 | 299 |

The cold difference is small and may vary with machine load. The restart result includes the existing disk cache.

For an isolated model access check, take the first 32 IDs from `startupCatalogue(root).rows` on a disposable copy of the vanilla files. Time ten passes through `snapshot.blocks.get(id)`, checking every name against its row. The upper median fell from 60.54 ms to 0.023 ms for a repeated pass. This measures in-process reuse after validation. It excludes HTTP, UI work and initial decoding.

Chromium checks each Display orientation and icon generation with a single request each for the font and background. Leaving the Display releases the font even when the next block uses the same atlas. Consecutive batch exports with the same layer set use one asset load, with a new load whenever the set changes.

## Earlier measurements

Measured on Linux with Node 22.16.0 and 1,516 vanilla blocks on 2026-12-12. The catalogue measurements compare baseline `b8c9c9f` with `8b375d3`. Both use Decoder 2.5.0 and StarMade-3D 1.0.2. The comparison isolates changes in BlockEditor.

## XML startup

Build the server and run the following command from BlockEditor.

```sh
npm run build --workspace=server
STARMADE_DIR=/path/to/StarMade node scripts/benchmark-startup.mjs
```

For the comparison, copy this script into the scripts directory of a built `a92a90a` checkout and set `BASELINE_SCRIPT` to that copy's absolute path. The script runs both versions with the disk cache removed before each first load. Each optimized run is followed by a restart with its cache intact. It verifies the SHA-256 of every complete JSON response including revisions. Only vanilla XML and type mappings are copied.

| Measurement | Previous first load | Parallel first load | Time saved | Cached restart |
| --- | ---: | ---: | ---: | ---: |
| Catalogue loading | 4,726 ms | 3,576 ms | 24.3% | 138 ms |
| Through first complete HTTP list | 5,053 ms | 3,779 ms | 25.2% | 490 ms |

All 15 responses matched. This comparison ran under substantial concurrent host load. Compare columns within the same run. The earlier, lighter-load comparison against `8d5e1e9` is preserved in the report at `a92a90a`.

The compiled server uses up to four temporary Node workers for vanilla XML of at least 1,000,000 bytes on hosts with two or more available CPUs. The editor validates the complete XML before dispatch, uses parser offsets to separate definitions and checks for missing or duplicate identities. Each worker calls the unchanged Decoder API. The server verifies source bytes again before using the results. Requests for the catalogue wait for the active load. Small inputs, unsupported layouts, single-core hosts and failed jobs use full serial decoding. The parallel path temporarily uses additional memory for worker runtimes and XML slices.

Times are medians of five samples per scenario with 1,516 blocks on Linux and Node 22.16.0. The timer starts immediately before catalogue loading. The second row includes loading, the first loopback HTTP request, decompression and JSON parsing. Neither row measures process launch or browser painting. The OS file cache may already be warm.

The editor reads and hashes the original XML and type mappings on every restart. A SHA-256 checksum binds the cached data to that digest, the resolved installation and the cache schema. On a miss BlockEditor validates the XML and calls Decoder, builds display data and records original character offsets. It replaces the cache through a temporary file. An unreadable, corrupt or unavailable cache, document-level DTD or unsupported layout leaves full decoding available. Use a trusted working directory. The checksum detects accidental damage and stale data, and does not authenticate local writers.

On a hit, the custom file still receives full validation. For a vanilla override, Decoder reads the selected fragment from the original source bytes. The editor checks its projected fields against the cached row and falls back to the full document on mismatch or parse failure. The original XML attributes and lexical extension fields remain available for edits. Writes retain the previous revision checks and atomic backup behavior.

## Reproduction

Run the same script against each server build, sequentially on the same host. For the baseline, copy the benchmark script into its scripts directory before running it.

```sh
npm ci
npm run build --workspace=server
STARMADE_DIR=/path/to/StarMade node scripts/benchmark-catalogue.mjs
```

The benchmark copies only BlockConfig.xml and BlockTypes.properties to a temporary installation. It binds a loopback port and writes overrides there. It reports milliseconds and checks the returned IDs, revisions and edited values. The first catalogue read and first HTTP list are single samples in a new process. The OS file cache may already be warm. Other rows are medians. HTTP timings include reading JSON when a body is returned.

The full refresh sends a small hitpoint patch and retrieves the entire list. The incremental cases request changes since the previous revision, once with a small patch and once with the complete draft as sent by the editor. Older servers return the full list. Both scenarios include JSON parsing and any client-side merge in Node. After each sequence the script checks every reconstructed field against a fresh full list.

| Operation | Samples | Baseline (ms) | Optimized (ms) | Speedup |
| --- | ---: | ---: | ---: | ---: |
| Initial catalogue read | 1 | 2952.91 | 2793.927 | 1.06× |
| First HTTP list after catalogue read | 1 | 1914.84 | 552.295 | 3.47× |
| Warm catalogue read in process | 31 | 102.48 | 0.036 | 2842.59× |
| HTTP unchanged list (304) | 11 | 1327.52 | 2.463 | 538.97× |
| HTTP single block | 11 | 120.31 | 4.344 | 27.69× |
| HTTP full list (200) | 7 | 1294.12 | 57.514 | 22.50× |
| Update in process | 5 | 2570.05 | 22.471 | 114.37× |
| HTTP patch and forced full refresh | 5 | 4497.95 | 149.432 | 30.10× |
| HTTP patch and incremental refresh | 5 | 4473.15 | 25.009 | 178.86× |
| HTTP complete draft and incremental refresh | 5 | 4585.97 | 24.929 | 183.96× |

The initial list contained 3,569,845 bytes of uncompressed JSON. The last incremental refresh with one custom block contained 2,990 bytes. Transfer size depends on compression. The first HTTP list follows the initial catalogue read, so both costs contribute to a cold start.

The 100× target is per operation. These timings do not establish frame rates, browser paint times, physical mobile performance or gains across different hardware. Large custom catalogues will have different write costs.

## Incremental refresh

After a successful write, the client requests `GET /api/blocks?since=<encoded ETag>`. With the immediately preceding revision and an unchanged vanilla base, the server sends the union of previous and current custom IDs. Each ID has either a current row (including a restored vanilla definition) or a deletion marker. The browser checks the base revision, merges in ID order and updates the revision on every row without mutating existing drafts.

A different installation, changed vanilla source, changed type mapping, skipped revision or server restart triggers a full response. Ordinary list reads remain compatible. The server caches the gzip representation on demand for each live snapshot. Incremental responses use private, no-store caching.

## Decoder and cache behavior

A separate comparison projected the same 1,516 Decoder models through both adapters with a fixed revision. All JSON objects matched by deep equality. Direct `toXmlNode()` took 476 ms versus 1,882 ms for serializing and parsing XML per block in that run. The initial catalogue still requires XML validation and Decoder parsing.

The server retains source buffers and the decoded base for the last installation, plus the active snapshot, projected fields and serialized list. Unchanged reads compare file identity, size and nanosecond modification and change timestamps. Filesystems with coarse timestamps can delay detection of same-size external changes. Writes recheck the full inputs before applying and committing edits. Existing editor tabs should reload before editing across this upgrade because the revision digest changed.

The browser sends the current ETag and reuses the same block array on HTTP 304. Search terms are normalized once per catalogue. Selection and draft edits can reuse unchanged cards and dropdown options.

A separate cold profile of 1,516 blocks timed the synchronous XML validator and Decoder calls inside `getCatalogue`. Of 2,526 ms, validation used 262 ms and `BlockConfig.fromXml` used 2,211 ms. Projecting the definitions then took 366 ms and JSON serialization took 31 ms. These are single-run diagnostics. The viewport changes do not accelerate XML parsing.

## Static viewport with StarMade-3D 1.4.0

BlockEditor now uses the 1.4.0 archive from [the upstream release](https://github.com/blackcancer/StarMade-3D/releases/tag/v1.4.0). Its SHA-256 matched the published SHA256SUMS. The renderer repository was unchanged.

The browser recipe observes Three.js `gl.info.render.frame` on a static cube in Chromium with SwiftShader at 1600 × 1100. After six settling callbacks it samples twelve browser animation callbacks, moves the camera through OrbitControls and samples four more callbacks.

| Build | Idle renders | Renders after moving the camera |
| --- | ---: | ---: |
| `8b375d3` with 1.0.2 | 12 | 4 |
| On-demand static preview with 1.4.0 | 0 | 1 |

This measures avoided render calls. GPU energy use and hardware frame rates were not measured. The editor keeps the Display screen and animated textures running while visible. Hidden panels suspend frames and retain icon capture. A capture requests a redraw after restoring the viewport. Changes to price or description keep the existing preview alive.

## Verification

`npm run release:check` includes the exact per-file coverage gate for all 50 production sources. The tooling suite has 6 tests, the server has 175 and the client has 284. The following counts cover runtime files changed across the optimization passes.

| File | Lines | Branches |
| --- | ---: | ---: |
| `client/src/3d/BlockViewer.tsx` | 66/66 | 55/55 |
| `client/src/3d/renderBlock.ts` | 27/27 | 33/33 |
| `client/src/App.tsx` | 60/60 | 55/55 |
| `client/src/components/layout/Properties.tsx` | 79/79 | 60/60 |
| `client/src/components/layout/propertyControls.tsx` | 26/26 | 19/19 |
| `client/src/components/sidebar/BlockList.tsx` | 40/40 | 41/41 |
| `client/src/hooks/useApi.ts` | 106/106 | 116/116 |
| `server/src/index.ts` | 10/10 | 7/7 |
| `server/src/services/blockWorker.ts` | 1/1 | 0/0 |
| `server/src/services/parallelBlocks.ts` | 33/33 | 25/25 |
| `server/src/api/blocks.ts` | 94/94 | 40/40 |
| `server/src/services/blockCatalog.ts` | 97/97 | 89/89 |
| `server/src/services/vanillaCache.ts` | 47/47 | 25/25 |
| `server/src/services/blockDto.ts` | 104/104 | 172/172 |

Chromium passed the desktop recipe and the French and English mobile layouts at 390 × 844. Checks included all six Display orientations, icon generation and restoration, conflict recovery and custom XML persistence. The source fingerprint was unchanged. No page errors or failed requests were recorded.
