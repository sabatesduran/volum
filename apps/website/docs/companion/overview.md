---
title: Volum on mobile
description: Browse, organize, and capture projects from iPhone, iPad, or Android.
---

# Volum on mobile

Volum Companion connects your phone or tablet to Volum Desktop or a self-hosted `volumd` server. Your library stays on the host you choose. You do not need a Volum account.

::: warning Beta availability
The mobile app is in early access. Android users can [download the signed ARM64 APK](https://volum.didac.dev/#mobile-download). iPhone and iPad users can [join the public beta through TestFlight](https://testflight.apple.com/join/Vcet13mC). See the [installation guide](./install) for requirements and updates.
:::

## What you can do

- Browse, search, filter, and favorite projects.
- Open collections, folders, and recent projects.
- Inspect photos, files, metadata, 3MF plates, BOMs, and assembly steps.
- Rotate and zoom supported models in the touch 3D viewer.
- Create share-ready project photos and animated videos in Photo Room.
- Edit approved organization and documentation fields while online.
- Take project photos or choose them from the photo library.
- Upload STL, 3MF, OBJ, STEP, and STP files into a managed library.
- Keep selected projects, folders, or collections available offline.

## What remains on the canonical machine

Mobile does not configure library roots, run backups, control scanning, launch slicers, clean duplicates, or perform host administration. Destructive and filesystem-wide maintenance stays on the canonical Desktop or server.

## Requirements

- A supported Volum Desktop with Companion Access enabled, or a compatible `volumd` server.
- A route from the mobile device to the host. Choose built-in or system Tailscale, a trusted LAN or VPN, Cloudflare Tunnel or another HTTPS route.
- A pairing payload created by the host.
- Host permission for edits and model uploads. Project photos have a separate permission.

## How data moves

Library requests use the route you choose. HTTPS or a VPN provides transport protection. A configured HTTPS proxy may process the traffic. Volum verifies the server identity and handles device authentication and revocation. Plain HTTP is accepted only on private addresses and networks.

Offline snapshots and media stay on the mobile device. The app labels cached information and does not imply it is current while the server is unavailable.

Next, [choose a network](./networking), [install the beta](./install), [pair a device](./pair), or learn to [create photos and videos](./photo-room).
