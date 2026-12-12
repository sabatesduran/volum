---
title: Photos and file uploads
description: Send workshop photos and 3D files directly to a managed Volum library.
---

# Photos and file uploads

Uploads travel directly through your selected private network, VPN, or HTTPS route to the canonical Volum host. They do not pass through a Volum cloud or relay.

The host must be online. Photos require **Allow photo uploads** (`VOLUM_PHOTO_UPLOADS` on a NAS). Model files require **Allow organization changes** (`VOLUM_ORGANIZATION_WRITES`). You can grant these permissions separately.

## Add a project photo

1. Open **Capture**.
2. Choose **Photo**.
3. Take a new photo or choose one from the photo library.
4. Select the destination project.
5. Add an optional caption.
6. Select **Add photo to project**.

Volum validates the image, stores it with the canonical project documentation, and refreshes the project after completion.

## Upload a 3D file

1. Open **Capture**.
2. Choose **3D file**.
3. Tap **Browse 3D files** and select an STL, 3MF, OBJ, STEP, or STP file.
4. Review the file on your device. To pick a different file, tap **Replace 3D file**.
5. Tap **Save to Volum**. Name a new project or select an existing managed project.
6. Tap **Save file** and keep the app open until the import completes.

Companion previews STL, 3MF, and OBJ files locally. STEP and STP previews are prepared by the host. Files larger than 100 MB and highly detailed models can skip the local preview. You can still save a supported file up to 500 MB. The host validates the file before importing it into the managed library.

## Cancel an upload

Use **Cancel upload** while progress is active. A cancel request cannot undo a file that has already completed import.

## Upload is unavailable

Check that:

- the host is online;
- the permission for this upload type is enabled;
- the host has a managed library for 3D file imports;
- the selected file uses a supported extension;
- the device has permission to access the selected photo or file;
- enough server storage is available.
