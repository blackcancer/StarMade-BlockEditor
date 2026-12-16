# StarMade BlockEditor 2.2.0

This update uses StarMade-Decoder 2.5.4 and StarMade-3D 1.5.0. The first launch rebuilds the vanilla catalogue cache. Subsequent reads reuse verified models. Selecting a face preserves the native mesh, rotating a Display reuses the font and screen, and consecutive icons using the same atlas layers share textures.

If Workshop diagnostics report missing links, choose **Identify retired blocks**. Matching entries from the game's backup appear beside their IDs. This lookup leaves installed blocks and custom files untouched.

## Upgrade

Save your edits and back up your custom files. Install Node.js 24 with npm and verify the downloads against SHA256SUMS.

- For the ZIP, extract into a fresh directory and run `start.bat` on Windows or `./start.sh` on Linux or WSL.
- For an existing source checkout, run `npm ci`, `npm run build` and `npm start` from the repository root.
- For the standalone package, allow access to GitHub release assets for Decoder and run `npm install ./starmade-blockeditor-2.2.0.tgz` followed by `npx --no-install starmade-blockeditor`.

Open http://127.0.0.1:3847 in a WebGL2 browser and select your local StarMade installation.
