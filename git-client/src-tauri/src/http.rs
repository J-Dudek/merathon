//! Client HTTP des appels aux forges (API, OAuth).
//!
//! Les autorités de confiance sont celles de Mozilla **et** celles du système : une forge
//! auto-hébergée signée par une autorité d'entreprise (déployée par la DSI dans le magasin
//! Windows, ou dans /usr/local/share/ca-certificates sous Linux) est ainsi acceptée.

use std::sync::{Arc, OnceLock};
use std::time::Duration;

use serde_json::Value;
use ureq::http::{Request, Response};
use ureq::tls::{Certificate, RootCerts, TlsConfig, TlsProvider};
use ureq::Body;

/// Taille maximale d'une réponse lue en mémoire.
const MAX_BODY: u64 = 10 * 1024 * 1024;

/// Agent partagé (connexions réutilisées, magasin de certificats chargé une seule fois).
fn agent() -> &'static ureq::Agent {
    static AGENT: OnceLock<ureq::Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        ureq::Agent::config_builder()
            // Le corps d'une réponse 4xx ou 5xx explique l'erreur : il est lu par l'appelant.
            .http_status_as_error(false)
            // Les variables d'environnement http_proxy et https_proxy restent sans effet.
            .proxy(None)
            .tls_config(tls_config())
            .build()
            .into()
    })
}

fn tls_config() -> TlsConfig {
    // `default_provider` de ring est déprécié faute d'algorithmes post-quantiques. aws-lc-rs, qui les a, demanderait
    // un compilateur C et CMake de plus pour Android, Windows et musl.
    #[allow(deprecated)]
    let provider = rustls::crypto::ring::default_provider();
    TlsConfig::builder()
        .provider(TlsProvider::Rustls)
        .unversioned_rustls_crypto_provider(Arc::new(provider))
        .root_certs(RootCerts::from(root_certs()))
        .build()
}

/// Un certificat illisible dans le magasin du système n'empêche pas d'utiliser les autres : ureq l'ignore.
fn root_certs() -> Vec<Certificate<'static>> {
    let mozilla = webpki_root_certs::TLS_SERVER_ROOT_CERTS.iter().map(|c| Certificate::from_der(c.as_ref()));
    let native = rustls_native_certs::load_native_certs().certs;
    mozilla.chain(native.iter().map(|c| Certificate::from_der(c.as_ref()).to_owned())).collect()
}

/// Réponse d'une forge, quel que soit son statut.
pub struct Reply(Response<Body>);

impl Reply {
    pub fn status(&self) -> u16 {
        self.0.status().as_u16()
    }

    /// 4xx ou 5xx.
    pub fn is_error(&self) -> bool {
        self.status() >= 400
    }

    pub fn text(mut self) -> Result<String, ureq::Error> {
        self.0.body_mut().with_config().limit(MAX_BODY).lossy_utf8(true).read_to_string()
    }

    pub fn json(mut self) -> Result<Value, ureq::Error> {
        self.0.body_mut().with_config().limit(MAX_BODY).read_json()
    }
}

/// Corps d'une requête.
pub enum Payload<'a> {
    None,
    Json(&'a Value),
    Form(&'a [(&'a str, &'a str)]),
}

/// Envoie une requête ; `Err` seulement si aucune réponse n'est arrivée.
pub fn send(method: &str, url: &str, headers: &[(&str, &str)], payload: Payload, timeout: Duration) -> Result<Reply, ureq::Error> {
    let mut request = Request::builder().method(method).uri(url);
    for (name, value) in headers {
        request = request.header(*name, *value);
    }
    let body = match payload {
        Payload::None if method == "GET" => {
            let request = agent().configure_request(request.body(())?).timeout_global(Some(timeout)).build();
            return agent().run(request).map(Reply);
        }
        // POST, PUT et PATCH sans contenu : corps vide, annoncé par `Content-Length: 0`.
        Payload::None => String::new(),
        Payload::Json(json) => {
            request = request.header("Content-Type", "application/json");
            json.to_string()
        }
        Payload::Form(form) => {
            request = request.header("Content-Type", "application/x-www-form-urlencoded");
            form_encode(form)
        }
    };
    let request = agent().configure_request(request.body(body)?).timeout_global(Some(timeout)).build();
    agent().run(request).map(Reply)
}

fn form_encode(form: &[(&str, &str)]) -> String {
    let encode = |s: &str| {
        s.bytes().fold(String::new(), |mut out, b| {
            match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => out.push(b as char),
                _ => out.push_str(&format!("%{b:02X}")),
            }
            out
        })
    };
    form.iter().map(|(k, v)| format!("{}={}", encode(k), encode(v))).collect::<Vec<_>>().join("&")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    const TIMEOUT: Duration = Duration::from_secs(5);

    /// Serveur d'une seule requête : renvoie `response` et donne la requête reçue, en minuscules.
    fn serve_once(response: &'static str) -> (String, std::thread::JoinHandle<String>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/api", listener.local_addr().unwrap());
        let handle = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut received = String::new();
            let mut buffer = [0u8; 4096];
            loop {
                let n = stream.read(&mut buffer).unwrap();
                received.push_str(&String::from_utf8_lossy(&buffer[..n]).to_lowercase());
                let Some((head, body)) = received.split_once("\r\n\r\n") else { continue };
                let expected = head.lines().find_map(|l| l.strip_prefix("content-length: ")).map_or(0, |v| v.parse::<usize>().unwrap());
                if n == 0 || body.len() >= expected {
                    break;
                }
            }
            stream.write_all(response.as_bytes()).unwrap();
            received
        });
        (url, handle)
    }

    const OK: &str = "HTTP/1.1 200 OK\r\nContent-Length: 11\r\nConnection: close\r\n\r\n{\"ok\":true}";

    #[test]
    fn sends_every_method_with_and_without_a_body() {
        let json = serde_json::json!({ "title": "x" });
        for method in ["GET", "POST", "PUT", "PATCH"] {
            let (url, received) = serve_once(OK);
            let reply = send(method, &url, &[("Accept", "application/json"), ("User-Agent", "Merathon")], Payload::None, TIMEOUT).unwrap();
            assert!(!reply.is_error());
            assert_eq!(reply.json().unwrap()["ok"], true);
            let received = received.join().unwrap();
            assert!(received.starts_with(&format!("{} /api http/1.1", method.to_lowercase())), "{received}");
            assert!(received.contains("user-agent: merathon"), "{received}");
            assert_eq!(received.contains("content-length: 0"), method != "GET", "{received}");
        }
        for method in ["POST", "PUT", "PATCH"] {
            let (url, received) = serve_once(OK);
            send(method, &url, &[], Payload::Json(&json), TIMEOUT).unwrap();
            let received = received.join().unwrap();
            assert!(received.contains("content-type: application/json"), "{received}");
            assert!(received.ends_with("{\"title\":\"x\"}"), "{received}");
        }
    }

    #[test]
    fn encodes_forms() {
        let (url, received) = serve_once(OK);
        send("POST", &url, &[], Payload::Form(&[("scope", "repo read:org"), ("clé", "a&b=c+d")]), TIMEOUT).unwrap();
        let received = received.join().unwrap();
        assert!(received.contains("content-type: application/x-www-form-urlencoded"), "{received}");
        assert!(received.ends_with("scope=repo%20read%3aorg&cl%c3%a9=a%26b%3dc%2bd"), "{received}");
    }

    #[test]
    fn error_statuses_keep_their_body() {
        let (url, received) = serve_once("HTTP/1.1 422 Unprocessable Entity\r\nContent-Length: 17\r\nConnection: close\r\n\r\n{\"message\":\"non\"}");
        let reply = send("POST", &url, &[], Payload::None, TIMEOUT).unwrap();
        assert!(reply.is_error());
        assert_eq!(reply.status(), 422);
        assert_eq!(reply.text().unwrap(), "{\"message\":\"non\"}");
        received.join().unwrap();
    }

    #[test]
    fn unreachable_server_is_an_error() {
        let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        assert!(send("GET", &format!("http://127.0.0.1:{port}/"), &[], Payload::None, TIMEOUT).is_err());
    }

    #[test]
    fn system_roots_are_added_to_mozilla_ones() {
        assert!(root_certs().len() > webpki_root_certs::TLS_SERVER_ROOT_CERTS.len());
    }

    /// Vérification manuelle d'une forge interne :
    /// `TLS_TEST_URL=https://gitlab.mon-entreprise.fr cargo test -- --ignored reaches_tls_test_url`
    #[test]
    #[ignore]
    fn reaches_tls_test_url() {
        let url = std::env::var("TLS_TEST_URL").expect("TLS_TEST_URL non défini");
        if let Err(e) = send("GET", &url, &[], Payload::None, Duration::from_secs(30)) {
            panic!("{url} : {e}");
        }
    }
}
