---
title: Browse and organize
description: Use the mobile library, collections, project details, and approved edits.
---

# Browse and organize

The mobile interface is organized around Library, Favorites, Capture, Collections, and Settings.

## Find a project

Use **Library** to browse the latest server state. Search and filters can narrow projects by supported metadata. Pull down on refreshable screens to request current data from the host.

Tap **Filter & sort** to choose a saved search, view, folder, file format, availability, tag or sort order. Tap **Show projects** to apply your changes. Closing the sheet discards them. Remove individual filters above the results, or tap **All projects** to reset the view. **Recent** starts with the projects you opened most recently.

The format badge shows the matching file type when a filter is active. **Host file** refers to availability on the computer or server. The cloud check mark identifies copies saved on your phone. When the host is unavailable, search and filters apply to those saved projects.

## Browse Nurb projects

On the Desktop hosting your library, open **Settings → Mobile access** and enable **Share Nurb projects**. Sharing starts off. It lets all paired devices read project and part names, saved previews and links to indexed exports. Python source, database files and absolute paths stay on the host. This requires a Desktop host and mobile app with Nurb sharing support.

On the phone, pull down to refresh **Library**. Search by project or part name, or choose **Filter & sort → Tag → Nurb**. Open a card to switch between previews or select an export to open its regular Volum project. A project can appear before it has any exports. See [Nurb projects on Desktop](../desktop/libraries#nurb-projects) for how folders are detected.

Nurb cards are read-only and require a connection. Favorites, Recent, folders, collections and offline copies show individual Volum projects, including indexed exports.

## Inspect a project

A project can include:

- original and printable file records;
- generated previews and a touch 3D view;
- 3MF plate and profile information;
- project photos;
- tags, collections, notes, and custom fields;
- bills of materials and assembly steps;
- material and cost information exposed by the server.

Large or unsupported viewer meshes fall back to the project cover rather than blocking the rest of the detail screen.

For supported models, tap **Photo Room** beside **View in 3D** to create a formatted image or model animation. See [Create photos and videos](./photo-room) for formats, scene controls, and export options.

## Make organization changes

Editing requires **Allow organization changes** on the host. Supported edits use server revisions so another device's newer change is not silently overwritten.

If Volum reports a conflict:

1. Refresh the project.
2. Review the current server value.
3. Apply your change again if it is still appropriate.

Edits are not queued while offline.

## Open a Desktop project by QR

A paired Desktop can display a project-specific QR code. On mobile, open the Library QR scanner and scan it to jump directly to that project.

The project code contains only server and project identifiers. It does not contain your bearer token or filesystem paths.
