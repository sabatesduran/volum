---
title: Managed mirror
description: Keep verified original files on a remote Desktop for offline opening and safe synchronization.
---

# Local project files

A managed mirror stores verified copies of original project files on a remote Desktop. It is optional and never contains a second Volum database.

## Choose what stays local

Pair Desktop with the same server as your phone. Open **Settings → Remote library → Local project files** or click the storage mode in the library header. Online changes in Volum go directly to the server in all three modes.

| Mode | What stays on the laptop | How to start |
| --- | --- | --- |
| **Online only** | No synchronized originals | Default after pairing |
| **Selected projects** | Files for chosen projects, folders and collections | Choose a local folder, then select **Keep on this Desktop** on a project or selection |
| **Entire library** | All available originals in active projects, including future additions | Choose a local folder and let the initial download finish |

Use a dedicated folder on the laptop outside Volum's app-data directory. Avoid network drives and the original library directory. Check available disk space first. Settings shows the last sync, local size, project count and errors. Select **Sync now** before leaving the network to check for pending changes.

With **Selected projects**, select **Keep this view on this Desktop** in a folder or collection to follow new matching projects automatically. Removing a local project creates an exclusion from broader rules. Switching from **Entire library** to **Selected projects** restores previous selections. If none exist, Volum starts with the projects already downloaded.

While Desktop is running, Volum checks for local file edits every five minutes. It also checks after reconnecting and when it detects server changes. Open the copy in the chosen folder to edit a managed file. New files should be added through **New project** or **Add files** in Volum. Dropping an unrelated file in the local folder does not upload it.

## What the mirror stores

The folder contains ordinary project files plus private synchronization state under `.volum/`. Partial downloads are resumable. A file becomes active only after its size and BLAKE3 `ETag` match the server revision.

The mirror does not store `volum.sqlite3`, tags, collections, notes, or other canonical metadata. Metadata browsing still requires the server.

## Synchronization rules

| Server copy | Mirrored copy | Result |
| --- | --- | --- |
| Unchanged | Unchanged | No transfer |
| Changed | Unchanged | Download and verify the server copy |
| Unchanged | Changed | Upload only if the server still has the downloaded revision |
| Changed | Changed | Preserve the local copy under `Conflicts/`, then download the server copy |
| Deleted or no longer selected | Unchanged | Remove the mirrored copy |
| Deleted or no longer selected | Changed | Preserve the edited copy under `Conflicts/` |

`Conflicts/` is preservation, not automatic merging. Review preserved files manually and explicitly upload or import the version you want to keep.

## Offline behavior

When the server is unavailable, open or reveal downloaded files from the offline screen. You can edit managed originals in an external app. Volum retries the connection automatically and reconciles those edits after the server returns. Search and library edits such as notes and tags require a connection. Linked originals can be downloaded, but the server accepts replacements only for managed files.

Use a separate [server backup](../server/storage-and-backups). Deleting a project on the server can also remove its synchronized originals from the laptop.

## Disable a mirror

Choose **Online only → Stop syncing files** to leave the existing folder on disk and pause transfers. To continue, choose a copy mode and **Resume in this folder**. **Use local library** opens an independent library whose changes stay on this computer. Remove mirror files manually only after confirming that the canonical server has the copies you need.
