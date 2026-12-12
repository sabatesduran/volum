//! Shared network boundary for Desktop and Companion.
use reqwest::{
    dns::{Addrs, Name, Resolve, Resolving},
    Method, RequestBuilder, Url,
};
use std::{
    net::{IpAddr, SocketAddr},
    time::Duration,
};

pub fn is_tailnet_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => matches!(ip.octets(), [100, 64..=127, _, _]),
        IpAddr::V6(ip) => ip.segments()[..3] == [0xfd7a, 0x115c, 0xa1e0],
    }
}

pub fn is_private_transport_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_private() || v4.is_loopback() || v4.is_link_local() || is_tailnet_ip(ip)
        }
        IpAddr::V6(v6) => v6.is_loopback() || v6.is_unique_local() || v6.is_unicast_link_local(),
    }
}

pub fn validate_base_url(value: &str) -> Result<String, String> {
    let url = Url::parse(value.trim()).map_err(|_| "The Volum server address is invalid")?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || url.path() != "/"
        || url.host_str().is_none()
        || url.port() == Some(0)
    {
        return Err("The Volum server address must contain only an http(s) origin".into());
    }
    check_destination(&url)?;
    Ok(url.origin().ascii_serialization())
}

fn check_destination(url: &Url) -> Result<(), String> {
    // Literal IPs bypass the connector's DNS resolver.
    let host = url.host_str().unwrap_or_default().trim_matches(['[', ']']);
    if url.scheme() == "http"
        && host
            .parse::<IpAddr>()
            .is_ok_and(|ip| !is_private_transport_ip(ip))
    {
        return Err(
            "Plain HTTP is allowed only on a private network or VPN. Use HTTPS for other servers."
                .into(),
        );
    }
    Ok(())
}

pub fn validated_url(base_url: &str, path: &str) -> Result<Url, String> {
    let origin = validate_base_url(base_url)?;
    if !path.starts_with('/') || path.starts_with("//") || path.contains(['\\', '\r', '\n', '\t']) {
        return Err("The companion request path is invalid".into());
    }
    Url::parse(&origin)
        .and_then(|base| base.join(path))
        .map_err(|_| "The companion request path is invalid".into())
}

struct PrivateDns;

fn allowed_answers(host: &str, addresses: &[SocketAddr]) -> bool {
    let magic_dns = host.trim_end_matches('.').ends_with(".ts.net");
    !addresses.is_empty()
        && addresses.iter().all(|addr| {
            if magic_dns {
                is_tailnet_ip(addr.ip())
            } else {
                is_private_transport_ip(addr.ip())
            }
        })
}

// Check the exact addresses consumed by the connector. A separate preflight
// lookup could return different answers, even for .local or .ts.net names.
impl Resolve for PrivateDns {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let host = name.as_str();
            let addresses: Vec<_> = tokio::net::lookup_host((host, 0)).await?.collect();
            if !allowed_answers(host, &addresses) {
                return Err("Plain HTTP requires a private server address".into());
            }
            Ok(Box::new(addresses.into_iter()) as Addrs)
        })
    }
}

#[derive(Clone)]
pub struct Client {
    https: reqwest::Client,
    private: reqwest::Client,
}

impl Client {
    pub fn new(connect_timeout: Duration, timeout: Duration) -> Result<Self, reqwest::Error> {
        let builder = || {
            reqwest::Client::builder()
                .connect_timeout(connect_timeout)
                .timeout(timeout)
                .redirect(reqwest::redirect::Policy::none())
        };
        Ok(Self {
            https: builder().https_only(true).build()?,
            private: builder().no_proxy().dns_resolver(PrivateDns).build()?,
        })
    }

    pub fn request(&self, method: Method, url: Url) -> Result<RequestBuilder, String> {
        check_destination(&url)?;
        let client = if url.scheme() == "http" {
            &self.private
        } else {
            &self.https
        };
        Ok(client.request(method, url))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_all_dns_answers_including_special_names() {
        let private = "192.168.10.8:0".parse().unwrap();
        let public = "203.0.113.8:0".parse().unwrap();
        let tailnet = "100.80.1.2:0".parse().unwrap();
        assert!(allowed_answers("workshop.local", &[private]));
        assert!(allowed_answers(
            "volum.example.ts.net",
            &[tailnet, "[fd7a:115c:a1e0::3]:0".parse().unwrap()]
        ));
        assert!(!allowed_answers("volum.example.ts.net", &[private]));
        for host in [
            "volum.example.ts.net",
            "printer.local",
            "localhost",
            "studio.example.org",
        ] {
            assert!(!allowed_answers(host, &[]));
            assert!(!allowed_answers(host, &[tailnet, public]));
        }
    }

    #[test]
    fn rejects_invalid_origins_and_paths_before_connecting() {
        for origin in [
            "http://[2001:db8::1]",
            "http://203.0.113.2",
            "https://volum.example.com:0",
            "https://example.com/a",
        ] {
            assert!(validated_url(origin, "/identity").is_err());
        }
        assert!(validated_url("https://volum.example.com", "/\t/other.example").is_err());
    }
}
