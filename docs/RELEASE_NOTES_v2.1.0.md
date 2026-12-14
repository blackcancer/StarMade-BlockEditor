# StarMade BlockEditor 2.1.0

This version uses StarMade-Decoder 2.5.2 and StarMade-3D 1.4.2. Node.js 24 is now the minimum supported runtime. The first launch rebuilds the local vanilla catalogue cache. Custom XML and image sheets remain in your game installation.

## Upgrade

Save your edits and back up your custom files. Install Node.js 24 with npm and verify the downloads against SHA256SUMS.

- For the ZIP, extract into a fresh directory and run `start.bat` on Windows or `./start.sh` on Linux or WSL.
- For an existing source checkout, run `npm ci`, `npm run build` and `npm start` from the repository root.
- For the standalone package, run `npm install ./starmade-blockeditor-2.1.0.tgz` followed by `npx --no-install starmade-blockeditor`.

Open http://127.0.0.1:3847 in a WebGL2 browser and select your local StarMade installation.
