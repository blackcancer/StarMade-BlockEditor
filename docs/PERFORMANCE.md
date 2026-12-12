# BlockEditor catalogue performance

Measured on Linux with Node 22.16.0 and 1,516 vanilla blocks on 2026-12-12. Baseline `b8c9c9f` and the optimized build both use Decoder 2.5.0 and StarMade-3D 1.0.2. The comparison isolates changes in BlockEditor.

## Reproduction

Run the same script against each server build, sequentially on the same host. For the baseline, copy the benchmark script into its scripts directory before running it.

```sh
npm ci
npm run build --workspace=server
STARMADE_DIR=/path/to/StarMade node scripts/benchmark-catalogue.mjs
```

The benchmark copies only BlockConfig.xml and BlockTypes.properties to a temporary installation. It binds a loopback port and writes overrides there. It reports milliseconds and checks the returned IDs, revisions and edited values. The first catalogue read is a single sample in a new process with no guarantee of a cold OS file cache. Other rows are medians. HTTP timings include reading JSON when a body is returned. The save and refresh case sends a small hitpoint patch followed by a full list read.

| Operation | Samples | Baseline (ms) | Optimized (ms) | Speedup |
| --- | ---: | ---: | ---: | ---: |
| Initial catalogue read | 1 | 4642.42 | 3373.745 | 1.4× |
| Warm catalogue read in process | 31 | 117.84 | 0.061 | 1923.0× |
| HTTP unchanged list (304) | 11 | 1630.31 | 6.276 | 259.8× |
| HTTP single block | 11 | 114.37 | 4.141 | 27.6× |
| HTTP full list (200) | 7 | 1764.05 | 104.103 | 16.9× |
| Update in process | 5 | 3366.59 | 19.905 | 169.1× |
| HTTP save and refresh | 5 | 6912.39 | 166.593 | 41.5× |

The 100× target is per operation. These timings do not establish frame rates, browser paint times, physical mobile performance or gains across different hardware. Large custom catalogues will have different write costs.

## Decoder and cache behavior

A separate comparison projected the same 1,516 Decoder models through both adapters with a fixed revision. All JSON objects matched by deep equality. Direct `toXmlNode()` took 476 ms versus 1,882 ms for serializing and parsing XML per block in that run. The initial catalogue still requires XML validation and Decoder parsing.

The server retains source buffers and the decoded base for the last installation, plus the active snapshot, projected fields and serialized list. Unchanged reads compare file identity, size and nanosecond modification and change timestamps. Filesystems with coarse timestamps can delay detection of same-size external changes. Writes recheck the full inputs before applying and committing edits. Existing editor tabs should reload before editing across this upgrade because the revision digest changed.

The browser sends the current ETag and reuses the same block array on HTTP 304. Search terms are normalized once per catalogue. Selection and draft edits can reuse unchanged cards and dropdown options.

## Verification

`npm run release:check` includes the exact per-file coverage gate for all 47 production sources. The tooling suite has 6 tests, the server has 153 and the client has 280. The following counts cover the changed runtime files.

| File | Lines | Branches |
| --- | ---: | ---: |
| `client/src/App.tsx` | 60/60 | 55/55 |
| `client/src/components/layout/Properties.tsx` | 79/79 | 60/60 |
| `client/src/components/layout/propertyControls.tsx` | 26/26 | 19/19 |
| `client/src/components/sidebar/BlockList.tsx` | 40/40 | 41/41 |
| `client/src/hooks/useApi.ts` | 97/97 | 104/104 |
| `server/src/api/blocks.ts` | 73/73 | 30/30 |
| `server/src/services/blockCatalog.ts` | 83/83 | 83/83 |
| `server/src/services/blockDto.ts` | 104/104 | 172/172 |

Chromium passed the desktop recipe and the French and English mobile layouts at 390 × 844. Checks included all six Display orientations, icon generation and restoration, conflict recovery and custom XML persistence. The source fingerprint was unchanged. No page errors or failed requests were recorded.
