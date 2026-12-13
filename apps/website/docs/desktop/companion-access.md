---
title: Companion Access
description: Make a Desktop library available to trusted mobile and Desktop clients.
---

# Companion Access

Use **Settings → Mobile access** to share a local Desktop library with trusted phones, tablets and other computers. Access starts disabled. A Desktop already using a remote library should pair new devices directly with the host.

## Choose a connection

| Option | Use it when | Address to expect |
| --- | --- | --- |
| **Tailscale** | Volum should join your tailnet as a separate device | `http://volum.example-tailnet.ts.net` |
| **System Tailscale** | The computer already runs Tailscale | `http://100.64.0.10:43821` |
| **Cloudflare Tunnel** | You run `cloudflared` on this computer | `https://volum.example.com` |
| **Custom** | You have a trusted LAN, VPN or another HTTPS proxy | A private HTTP or trusted HTTPS origin |

### Built-in Tailscale

1. Install and connect Tailscale on the **client**. The host can join through Volum itself.
2. Select **Tailscale** on the host. Optionally set the preferred hostname under **Advanced settings**.
3. Choose **Sign in with browser**. Approve the Volum device in Tailscale. If your tailnet requires separate device approval, complete it in the admin console. Use **Reopen sign-in** if you closed the browser.
4. Return to Volum and wait for **Available on your selected network**. Use the exact assigned address. Tailscale may add a suffix such as `-1` to avoid a name collision.

For unattended enrollment, expand **Use an auth key** and choose **Connect using auth key**. Volum keeps the node identity locally. Turning access off preserves that identity. **Sign out of Tailscale** removes it from this computer. Manage the node separately in the Tailscale admin console.

The built-in connection is experimental on Apple silicon Macs, Linux x86_64 and ARM64, and Windows x86_64. On Intel Macs and Windows ARM64, choose another connection. The embedded listener uses HTTP on port 80 inside Tailscale. Check [MagicDNS](https://tailscale.com/docs/features/magicdns) and the tailnet policy if a client cannot reach it.

### System Tailscale

Sign in and connect using the Tailscale app on both devices. Choose **System Tailscale → Save network settings** and turn on **Mobile access**. Volum reads the connected node from the Tailscale CLI. Use the port shown by Volum, which can differ from `43821` if that port is in use.

### Cloudflare Tunnel

Use a dedicated public hostname and a [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/concepts/routing/) that you manage.

1. Run `cloudflared` on the Desktop host. Route the hostname to the **HTTP** service `http://127.0.0.1:43821` on that machine.
2. Select **Cloudflare Tunnel** in Volum. Enter just the public HTTPS address, such as `https://volum.example.com`. Leave out paths, credentials and query parameters.
3. Choose **Save network settings** and turn on **Mobile access**. **Local listener ready** confirms that Volum is listening on loopback. Volum does not provision, launch or monitor the tunnel.
4. On the client, check that `https://volum.example.com/identity` returns JSON. If you see HTML or a redirect, review [tunnel requirements](../server/networking#cloudflare-tunnel) before pairing.

### Custom URL

Enter a private IP assigned to this computer under **Listen on this private IP**. Enter the complete client URL under **Address clients will use**, for example `http://192.168.1.20:43821`. A reverse proxy can advertise a different HTTPS origin. Save the settings and turn on access. Wildcard listeners and public HTTP addresses are blocked.

## Choose write permissions

**Allow organization changes** controls edits to projects and documentation, plus managed file uploads. **Allow photo uploads** independently permits adding photos. Leave both disabled for browsing only.

**Share Nurb projects** separately allows all paired devices to read local project and part names, saved previews and links to indexed exports. It starts disabled. See [Browse Nurb projects](../companion/use#browse-nurb-projects).

## Pair a device

1. Choose **Pair a device**. Check the address and edit it if this client needs another route to the same host.
2. Scan the QR code on mobile or choose **Copy pairing data** for another [Desktop](./remote-desktop). **Copy address** copies only the URL.
3. Complete pairing within five minutes. Create a fresh code for each device.

The QR code and copied payload contain the same one-use secret. Share them only with the intended device. The client checks the server ID and protocol before exchanging the secret for a device token.

## Revoke a device

Open **Settings → Mobile access**, find the device, and choose revoke. Its token stops working on the next request.

Turning Companion Access off closes the listener immediately. Paired-device records remain until you revoke them.

## Keep access available after closing the window

Enable [menu-bar or system-tray operation](./menu-bar). Closing the main window will then leave Volum running for indexing and Companion Access. Use the tray menu's explicit **Quit Volum** command when you want the process and server to stop.
