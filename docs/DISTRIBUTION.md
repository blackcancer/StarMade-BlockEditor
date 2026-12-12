# Distribution

The private workspace produces two standalone CLI packages and a source ZIP. Packaging and push validation never create tags or publish anything.

| Registry | Package | Archive for 2.0.0 |
| --- | --- | --- |
| npmjs | `starmade-blockeditor` | `starmade-blockeditor-2.0.0.tgz` |
| GitHub Packages | `@blackcancer/starmade-blockeditor` | `blackcancer-starmade-blockeditor-2.0.0.tgz` |

## Prepare a candidate

Use a clean Linux checkout with Node.js 22.16 or newer, npm, Git and tar. Run `npm ci`, `npm run release:check` with the local game and Chromium configured as described in the README, then `npm audit --audit-level=low` and `npm run package:check`. The latter requires the validated build. It packs both variants, installs each in a fresh directory and checks the public Decoder digest, CLI, health response and web assets. Push CI runs the same packaging checks after validation. The game-dependent browser checks remain local.

In `release/v2.0.0`, run `sha256sum -c SHA256SUMS`. Confirm that COMMIT matches the green GitHub Actions run. Use one complete set of artifacts throughout publication. The repository has no declared redistribution license for BlockEditor, so its manifests use UNLICENSED. Confirm distribution rights before publication.

## Only after publication approval

1. Create a GitHub release for tag v2.0.0 at the exact commit in COMMIT. Use RELEASE_NOTES_v2.0.0.md as the body and attach the ZIP, both tarballs, notes, COMMIT and SHA256SUMS.
2. Run the GitHub Packages workflow manually from main with the published tag. It checks the latest stable release and scoped archive before publishing. Verify package visibility for the intended audience.
3. From the verified candidate folder, authenticate with npmjs and run `npm publish ./starmade-blockeditor-2.0.0.tgz --registry=https://registry.npmjs.org --access public --ignore-scripts`. Compare `npm view starmade-blockeditor@2.0.0 dist.integrity` with the local SHA-512 digest encoded as base64 with a sha512- prefix. Check that the latest tag resolves to 2.0.0.

Registry users can then run `npx starmade-blockeditor@2.0.0`. For GitHub Packages, configure the @blackcancer scope for https://npm.pkg.github.com, authenticate with package read access and run `npx @blackcancer/starmade-blockeditor@2.0.0`.
