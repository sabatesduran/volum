# Changelog

All notable changes to Volum are documented here.

## [0.4.1] - 2026-12-13

### Nurb on mobile

- Browse Nurb projects on your phone, including designs without exports. Search by project or part name, switch between saved previews and open linked exports from a single card.
- Update both Volum Desktop and the mobile app to 0.4.1. On the host, enable **Settings → Mobile access → Share Nurb projects**, then pull down to refresh the mobile library. Sharing is off by default. All paired devices can read the shared cards. Source code and local paths stay on the host.

### Mobile library

- Review active filters above the grid and remove them individually. **Show projects** applies your choices. Closing the sheet discards unfinished changes.
- **Recent** starts with the projects you opened most recently. When you filter by format, the card shows the matching file type and the online viewer opens that file when available.
- Offline search and format filters now include secondary files. STP and STEP appear under the same filter.

### Downloads

- Android checksum files now refer to the downloaded APK by filename, so you can verify it directly from the download folder.

## [0.4.0] - 2026-12-12

### Before upgrading

- Back up the library database, managed originals and photos before the first launch. On a NAS, back up both `/config` and `/library`. Upgrade the host first, then update paired clients. The Companion protocol remains at version 1.
- Web imports from MakerWorld and Printables have been retired. Existing files stay in the library. The migration archives the source records in the database, converts source filters to tags and keeps saved weights editable as manual estimates. To roll back, restore the pre-upgrade backup with the previous version.

### Added

- On supported Desktop builds, sign in to Tailscale in a browser or use an auth key to give Volum its own private address. The built-in connection is experimental. System Tailscale is still available.
- Choose Cloudflare Tunnel to advertise a public HTTPS address while listening only on this computer. Configure and run `cloudflared` separately. Custom connections support private networks and other HTTPS proxies.
- Copy one-time pairing data from a Desktop host to another Desktop, or scan the same code on a phone. Choose a separate code for each device.
- Browse local Nurb projects and folders in a read-only view on Desktop. Inspect local 3D files on mobile before saving them and open supported previews in Photo Room.

### Improved

- Desktop organizes library, connection, backup and update settings into clearer sections. Remote libraries support online-only access, selected local projects or a complete local copy.
- Mobile can reopen saved projects offline and reuse cached previews. Desktop and mobile share OBJ and 3MF parsing, with better handling of multipart geometry.
- The website includes interactive model previews, GitHub stars and updated setup guides.

### Fixed

- Fixed library scanning, paging through results and OBJ triangle counts. Desktop skips redundant work when syncing unchanged files to a mirror.
- Mobile preserves searches and scroll position when returning from a project. All four demo projects now open, and demo searches, collections and favorites show matching results.
- Photo capture searches the full library and clears the destination when the search changes. Project details and Photo Room respect separate photo and editing permissions.
- Mobile controls fit smaller screens. The 3D viewer fits long models in portrait and keeps the selected part clear of its measurements. Android keeps navigation clear of the system bars, and Back closes the current panel before leaving the project.
- The native clients check the actual DNS answers used for private HTTP connections, including MagicDNS and local names. Mobile verifies the QR address and server protocol before sending a pairing secret.
- System Tailscale checks for an active connection and an assigned tailnet address. Embedded browser sign-in accepts only the Tailscale login origin.
- Updated `ws`, DOMPurify, `serde_json` and the 5.x branch of `curve25519-dalek`. The remaining 4.1.3 dependencies use the stable Rust toolchain as recommended by [RustSec](https://rustsec.org/advisories/RUSTSEC-2026-0620.html).

## [0.3.0] - 2026-11-03

### Added

- Companion Access for securely pairing trusted phones, tablets, and other desktops over Tailscale, private networks, or HTTPS, with scoped permissions and immediate device revocation.
- The Volum Companion 1.0 beta for iPhone, iPad, and Android, including library browsing, search, project documentation, offline access, touch 3D inspection, photo capture, file uploads, and organization tools.
- The headless `volumd` server, a browser administrator, and Docker Compose deployment for an always-on library on a NAS or home server.
- Managed project storage, portable project packages, remote Desktop access, and guided library migration to a new local or network location.
- Object-level selection, isolation, and visibility controls for inspecting multipart models.

### Improved

- Project details now support photos, custom fields, bills of materials, assembly steps, notes, and cost information across supported clients.
- Desktop, mobile, server, and shared components now live in one validated monorepo with a generated OpenAPI contract and shared design, viewer, photo-room, and utility packages.
- Release automation now validates versions, changelog-derived notes, installers, mobile builds, container startup, API drift, visual regressions, and bundle budgets.

### Security

- Pairing uses short-lived one-use secrets, hashed and revocable device tokens, server-identity verification, native credential vaults, bounded requests, and independently configurable organization, photo, and model-upload permissions.
- Existing Companion beta pairings migrate from Stronghold to the native credential vault only after the replacement credentials have been verified.

## [0.2.0] - 2026-09-23

### Added

- Project bundles that keep printable files, source geometry, plates, and versions together, with manual merge, split, and primary-preview controls that persist across rescans.
- Geometry-aware duplicate detection across formats and orientations, with keeper recommendations, metadata transfer, false-match dismissal, and optional OS Trash cleanup.
- Versioned all/any smart-collection rules and reusable saved searches.
- OpenCascade-backed STEP/STP metadata, interactive tessellation, thumbnails, and geometry analysis on every supported desktop platform.

### Improved

- Library and detail interfaces now present projects rather than treating every file as an isolated model.
- Duplicate cleanup preserves companion files and organization metadata, and never permanently deletes source files.

## [0.1.10] - 2026-09-23

### Added

- Portable, checksummed ZIP backups containing a consistent SQLite snapshot and user-owned media, with bounded validation and restart-safe restore.
- Manual, daily, weekly, or monthly backups to local folders, mounted network shares, and direct WebDAV destinations.
- Per-destination retention, connection testing, backup history, remote archive browsing, and automatic retry when a scheduled destination becomes available.
- WebDAV secrets stored in the operating system credential manager rather than Volum's database.

### Improved

- Theme, language, grid density, and sort preferences now mirror into the database so they survive a full restore.
- Backups can be restored from the first-run screen, and offline libraries can be reconnected at a new path without losing their metadata.
- Missing mounted backup folders now fail safely and retry later instead of being recreated on the local disk.

## [0.1.9] - 2026-09-22

### Improved

- The Folders header action now opens the native folder picker, adds the selected library, and starts indexing it immediately.
- Quick filters are larger and easier to read, with a custom Volum calendar replacing the inconsistent system date picker.
- The library header now always shows the total number of indexed models.
- The product website has clearer navigation, updated sharing artwork and metadata, corrected download/version information, and privacy-safe website analytics.

### Accessibility

- Date pickers now support outside-click dismissal, Escape-to-close with focus restoration, localized labels, and constrained From/To ranges.
- Mobile website navigation now supports active-section states, Escape dismissal, outside-click dismissal, and improved focus behavior.

## [0.1.8] - 2026-09-22

### Fixed

- Model cards no longer overlap after a library finishes loading or the grid is resized.
- Linux filesystem reads no longer trigger continuous rescans or leave the library stuck on “Building previews.”

[0.4.1]: https://github.com/sabatesduran/volum/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/sabatesduran/volum/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/sabatesduran/volum/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/sabatesduran/volum/compare/v0.1.10...v0.2.0
[0.1.10]: https://github.com/sabatesduran/volum/compare/v0.1.9...v0.1.10
[0.1.9]: https://github.com/sabatesduran/volum/compare/v0.1.8...v0.1.9
[0.1.8]: https://github.com/sabatesduran/volum/compare/v0.1.7...v0.1.8
