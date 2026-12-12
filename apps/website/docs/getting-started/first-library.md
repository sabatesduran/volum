---
title: Create your first library
description: Choose linked folders or a managed library and complete the first scan.
---

# Create your first library

Volum can index files where they already live or manage a library folder for you. The choice controls what file operations Volum may perform.

## Option 1: link an existing folder

Use a linked folder when your current folder layout should remain authoritative.

1. Open Volum.
2. Under **Use my existing projects**, select **Choose a project folder**.
3. Choose a folder containing STL, 3MF, OBJ, STEP, or STP files.
4. Leave Volum open while the initial scan builds metadata and previews.

Volum watches linked folders but does not automatically rename or reorganize their files. Collections, tags, favorites, notes, and project documentation live in the Volum database.

## Option 2: create a managed library

Use a managed library when Volum should safely own the project layout and support uploads, renames, Trash, and restore.

1. Open Volum.
2. Under **Start a new Volum library**, select **Choose library location**.
3. Choose an empty or dedicated folder.
4. Let Volum create its `Projects`, `Inbox`, and `Trash` structure.

Do not independently rearrange files inside a managed library while Volum is running.

After onboarding, add another linked folder from **Settings → Library → Linked folders → Add folder**. If no managed library is configured yet, the same page offers a **Choose…** action for the managed Volum library.

## During the first scan

Projects appear progressively. Metadata and thumbnails can continue in the background after the first items are visible. Large libraries and STEP files take longer because Volum parses actual geometry.

You can pause or resume indexing from the Desktop interface. Missing removable or mounted folders retain their metadata and can be reconnected later.

## Make room for more projects

Click the arrow beside the Volum logo to collapse the sidebar to icons. Click it again to bring back the labels. Volum remembers your choice on this device. Narrow windows switch to icons automatically.

## Inspect a project

Open a project to see its dimensions and available print settings. Expand a section in the side panel to check costs, manage files, organize the project, or add notes. Use **Hide project details** at the top right to give the model the full window.

The viewer shows the print bed by default. Click the grid beside the camera views to hide it or bring it back. For a 3MF with several plates, use the selector beside the grid to switch plates or choose **All plates**. Switching plates keeps your bed visibility setting.

## Protect the library

- Back up original model folders using your normal filesystem or NAS backup.
- Use Volum backups for the database, preferences, and user-owned media.
- Never synchronize a live `volum.sqlite3`, `-wal`, or `-shm` file.
- For a managed server library, back up the database and managed files together.

For a deeper comparison, see [Linked and managed libraries](../desktop/libraries).
