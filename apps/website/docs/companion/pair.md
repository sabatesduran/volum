---
title: Pair a mobile device
description: Pair Volum on mobile with a Desktop host or dedicated server.
---

# Pair a mobile device

Pairing approves one device and gives it a unique revocable token. The QR payload expires after five minutes and stops working after one successful pairing.

## Prepare the host

For a Desktop host:

1. Open **Settings → Mobile access**.
2. [Choose a route](../desktop/companion-access) using built-in Tailscale, System Tailscale, Cloudflare Tunnel or a custom URL.
3. Sign in with the built-in option or save your network settings and turn on **Mobile access**.
4. Select **Pair a device**. Edit the advertised address before showing the QR code if this client must use another route.

If a NAS hosts your library, pair the phone directly with `volumd`. Generate a separate code for each device. The laptop can then be off while the phone uses the NAS.

1. Open the server's `VOLUM_PUBLIC_URL` in a browser.
2. Sign in as the administrator.
3. Select **Pair device**.
4. Leave the QR dialog open while connecting the phone.

The older `VOLUM_PRINT_PAIRING=true` container-log workflow remains available as an emergency fallback.

## Scan the code

1. Connect the phone or tablet to the selected private network/VPN, or confirm the HTTPS address is reachable.
2. Open Volum.
3. Select **Scan pairing code**.
4. Allow camera access when prompted.
5. Point the camera at the host's QR code.
6. Volum verifies the server identity and connects automatically over Tailscale or HTTPS.
7. If that first connection fails, review or edit the detected address and select **Verify and connect** to retry without changing the one-time secret.

Private HTTP still requires explicit confirmation that you trust the LAN or VPN to protect the connection. Public HTTP is blocked.

If camera access is unavailable, choose **Enter pairing data manually** and paste the complete payload from **Copy pairing data**. The address by itself is insufficient.

## Confirm the connection

Open **Settings** on mobile and verify:

- the expected host name;
- the server address;
- a connected project count;
- the expected protocol version.

If the address later changes but the same server is available by another route, edit it in mobile Settings. Volum calls `/identity` without a token and verifies the same server ID before saving or sending authenticated requests.

## Revoke or unpair

**Revoke from the host** when a device is lost or should no longer have access. Revocation takes effect on its next request.

**Unpair this device** removes the saved credential and attempts to clear this server’s offline content. If the connection is verified, Volum also requests revocation on the host. If you are offline or the request fails, revoke the device on the host separately.

## Pairing failures

Create a fresh payload if the code expired or was already used. Check the selected network route, VPN/ACL and firewall rules, DNS resolution, and port `43821` where applicable.

See [Troubleshooting](../help/troubleshooting) for detailed checks.
