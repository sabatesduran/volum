---
title: Linked and managed libraries
description: Understand how Volum treats files in linked folders and managed libraries.
---

# Linked and managed libraries

Both library types use the same project model, search, previews, collections, and documentation. The difference is who owns the filesystem layout.

Manage linked folders and the optional managed library under **Settings → Library** on the canonical Desktop.

## Linked folders

In a linked folder, your existing directory structure remains authoritative.

Volum can:

- index and watch supported files;
- detect moved files using fingerprints;
- group related files into projects;
- generate cacheable thumbnails and viewer meshes;
- open or reveal files through the operating system.

Volum does not automatically rename or reorganize linked source files. Operations that require ownership of a project folder are intentionally limited.

Linked folders are suitable for existing archives, removable drives, and mounted NAS shares.

## Nurb projects

In a local Desktop library, Volum automatically tags Nurb projects and shows one card per project. Choose **Filter → Tag → Nurb**, or search for a project or model by name. Open the card to switch between its models. The automatic tag leaves your own tags unchanged.

For **Nurb Desktop**, Volum opens the local database in read-only mode and displays the previews Nurb has already saved. Check the detected paths in **Settings → Applications**. Keep a separate backup of your Nurb library.

For **folder projects**, link the folder containing `parts/` in **Settings → Library**. Volum checks for a Nurb import and a part or assembly decorator in `parts/*.py` without executing Python. The card groups supported exports in `build/` and matching files at the project root. Select an export to open it in the Volum viewer. The original files and project records stay in place.

A project can appear before its first export. Volum treats a Nurb database project and a separate folder checkout as independent copies, even if they have the same name. An isolated STL or 3MF may lack enough information to identify its origin.

To let paired devices browse these cards, turn on **Settings → Mobile access → Share Nurb projects**. See [Browse Nurb projects on mobile](../companion/use#browse-nurb-projects) for what gets shared.

## Managed libraries

In a managed library, Volum owns a predictable layout:

```text
Volum Library/
├── Projects/
├── Inbox/
└── Trash/
```

This allows Volum to:

- create empty projects;
- import files from Desktop or Companion;
- rename projects through the storage pipeline;
- move projects to Trash, restore them, or permanently delete them;
- keep project files together when remote clients make approved changes.

Use a dedicated folder and let Volum perform managed operations. Avoid moving managed files manually while the canonical service is running.

## Convert a linked project

The canonical Desktop can copy or move a linked project into a managed library:

1. Open the project.
2. Choose **Organize in Volum**.
3. Select a managed library.
4. Preview the operation.
5. Choose copy or move and confirm.

This operation remains host-only because it changes authoritative filesystem storage.

## What a Desktop backup includes

Desktop backups contain Volum data, photos and the files in your managed library when that folder is available. Connect the drive before running a backup. Back up linked folders separately because Volum leaves their files in place.

For `volumd`, snapshot the server database and managed library together. See [Storage and backups](../server/storage-and-backups).
