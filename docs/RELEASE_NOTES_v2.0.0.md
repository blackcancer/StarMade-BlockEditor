# StarMade BlockEditor 2.0.0

## Upgrading from 1.1.3

Save your edits and back up your custom XML and atlases before updating. Reload the catalogue before editing because the revision format has changed. Use Node.js 22.16 or newer and a WebGL2 browser. Game assets come from your local StarMade installation.

## Highlights

- Manage named projects, exchange ZIPs, preview XML merges and reassign IDs with reference checks.
- Find blocks using favorites, history, filters, categories and the grid. Pin frequent commands to the responsive ribbon and search seven property sections.
- Recover drafts, resolve conflicting changes field by field and restore XML backups. Review bulk edits and export Workshop comparisons as CSV.
- Edit individual faces, inspect shared textures and export PNG icons. Explore the native preview with the camera cube and full-screen controls.
- Load large catalogues with parallel decoding and reuse a verified cache across restarts. Includes StarMade-Decoder 2.5.0 and StarMade-3D 1.4.0.

## Installation

Verify the downloaded files against SHA256SUMS. Extract StarMade-BlockEditor-v2.0.0.zip and run start.bat or ./start.sh from the extracted directory. Alternatively, install starmade-blockeditor-2.0.0.tgz with npm and run `npx --no-install starmade-blockeditor`. The blackcancer-prefixed archive contains the same editor under the GitHub Packages scope.

Open http://127.0.0.1:3847 and select your StarMade installation. Settings are saved in the working directory.

## License

BlockEditor is released under the MIT License. Copyright (c) 2026 InitSysRev. Third-party components and StarMade game assets retain their own terms.
