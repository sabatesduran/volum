---
title: Install the mobile beta
description: Install the Android beta or join the iOS beta through TestFlight.
---

# Install the mobile beta

Volum Companion is currently an early-access application. Android is available as a signed APK, while iPhone and iPad builds are distributed through Apple TestFlight. Public App Store and Google Play listings are not available yet.

## Android: install the signed APK

Volum publishes a signed ARM64 APK with each GitHub release. Open the [mobile download section](https://volum.didac.dev/#mobile-download) on your Android device and select **Download Android APK**.

Android may ask you to allow your browser to install apps from this source. Approve the request for this installation, open the downloaded APK, and confirm the installation. Volum requires Android 7 or later on an ARM64 device.

The APK and its SHA-256 checksum are published together on [GitHub Releases](https://github.com/sabatesduran/volum/releases). Future APK releases must be installed from the website or GitHub because this beta does not use Google Play updates.

## iPhone and iPad: TestFlight

Open the [Volum Companion public beta](https://testflight.apple.com/join/Vcet13mC) on your iPhone or iPad. Install Apple’s free TestFlight app if prompted, then select **Accept** and **Install**.

Check the version and build shown in TestFlight. The iOS beta is distributed separately and may appear later than the GitHub release. Apple may limit access when the beta reaches its tester capacity.

Do not install mobile packages from unofficial mirrors. Pairing tokens grant access to private library metadata and should only be handled by builds you trust.

## Build from source

Developers can build the Tauri mobile project in the `apps/mobile/` directory. You will need:

- Node.js 22.23.4, pinned in `.nvmrc`;
- Rust 1.99.1, pinned in `rust-toolchain.toml`;
- Tauri 2 mobile prerequisites;
- Android Studio and the Android SDK/NDK for Android;
- macOS, Xcode, and an Apple Development team for iOS device builds.

See [Mobile development](../development/mobile) for exact repository commands.

## Before opening the app

1. Confirm the mobile device can reach the Volum host. Choose a [connection route](./networking) that matches the host configuration.
2. If you use a LAN, WireGuard, Twingate, ZeroTier, or another VPN, confirm its private route is active. Public routes require trusted HTTPS.
3. Confirm the Volum host is online.
4. Ask the host owner to create a new pairing code.

The app can request camera access when you scan a QR code or take a project photo. Photo library and notification permissions are requested when you use those features.
