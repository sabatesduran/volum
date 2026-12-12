---
title: Server networking
description: Restrict volumd to Tailscale, another private network, or trusted HTTPS.
---

# Server networking

`volumd` authenticates every library request, but authentication does not replace transport security or firewalling.

## Recommended: Tailscale

Run Tailscale on the NAS. Use the host’s tailnet IPv4 address, or a MagicDNS name if the container and clients can resolve it.

```dotenv
VOLUM_PUBLIC_URL=http://100.64.0.10:43821
```

Tailscale encrypts traffic between Tailnet devices even though the application URL uses `http://`. Volum separately requires a paired device token.

Configure the host firewall and Tailscale ACLs so only intended Tailnet devices can reach TCP port `43821`.

## Other private networks and VPNs

LAN, WireGuard, Twingate, ZeroTier, and similar private routes can use HTTP when the advertised IP is private or the hostname resolves entirely to private addresses:

```dotenv
VOLUM_PUBLIC_URL=http://10.8.0.12:43821
```

The route must be trusted to protect traffic from interception. Restrict port `43821` to the intended private interface and clients. Do not treat a bearer token as a substitute for network isolation or encryption.

## Understand the Compose port

The included Compose file publishes port `43821` on all IPv4 host interfaces by default. To narrow this, set `VOLUM_PUBLISH_IP` in the Compose environment to a specific IPv4 address assigned to the host. Keep `VOLUM_BIND=0.0.0.0:43821` inside the container. Use the selected host address for readiness checks.

Do not rely on the pairing token as the only boundary. Restrict the port with the NAS firewall, host firewall, or an explicitly scoped Docker publishing configuration.

Never forward plain HTTP port `43821` from an internet router.

## HTTPS reverse proxy

Use trusted HTTPS for any public or otherwise non-private origin. A reverse proxy must:

- terminate TLS with a certificate trusted by the client operating system;
- preserve request methods, authorization headers, range requests, and ETags;
- allow large streaming uploads within your chosen policy;
- forward to `volumd` on the private network;
- avoid logging bearer tokens, pairing payloads, filenames, searches, or notes.

Set `VOLUM_PUBLIC_URL` to the public-facing HTTPS origin, without a path:

```dotenv
VOLUM_PUBLIC_URL=https://volum.example.net
```

Desktop and mobile accept trusted HTTPS origins. Both block public HTTP. Clients verify `/identity` before sending a pairing secret and do not follow redirects.

## Cloudflare Tunnel

For a connector running directly on the Docker host, use the following Compose settings with your own hostname.

```dotenv
VOLUM_PUBLISH_IP=127.0.0.1
VOLUM_PUBLIC_URL=https://volum.example.com
```

1. Configure the [Cloudflare Tunnel route](https://developers.cloudflare.com/tunnel/concepts/routing/) for that hostname with service `http://127.0.0.1:43821`. If the connector runs in another container, use a shared private Docker network and `http://volumd:43821` as its service. Each container has its own loopback interface.
2. Recreate the service with `docker compose up -d`. Check `http://127.0.0.1:43821/readyz` on the host and `https://volum.example.com/identity` from a client. The latter must return JSON and the expected server ID.
3. Pair through the HTTPS address. Keep the API out of shared caches. Check provider request-size and timeout limits before transferring large files.

A published hostname sends traffic through Cloudflare and can make the browser administrator reachable. Restrict its audience, protect administrator routes and use a strong unique password. If your policy requires the entire API to be behind an interactive login, use a private route instead. Native Volum clients do not handle browser challenges or send [Cloudflare Access service credentials](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/). Keep those credentials out of pairing data.

## Unauthenticated endpoints

The following endpoints work without a bearer token.

- `/healthz` for process health;
- `/readyz` for process and database readiness;
- `/identity` for minimal server and protocol identity;
- `/pair` for a valid, short-lived pairing session.

When the web administrator is enabled, it also serves its page and assets, `GET /api/v1/web/bootstrap` and `POST /api/v1/web/login`. Login requires the administrator password. Admin routes require an administrator token. All library endpoints require a valid device token.

## Test from a client

From a client on the selected route, first verify readiness:

```bash
curl --fail http://volum-nas.example.ts.net:43821/readyz
```

If this fails, check DNS, VPN or Tailscale status, ACLs, the NAS firewall, Docker port publishing, and the container log before retrying pairing.
