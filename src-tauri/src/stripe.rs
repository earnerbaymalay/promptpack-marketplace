// Client-side paid pack verification & download helpers.
// Stripe Checkout session creation and webhook signature verification are
// intentionally handled server-side by the Cloudflare Fulfillment Worker
// (never in the desktop client binary).

use crate::{AppConfig, SharedState};
use anyhow::Result as AnyhowResult;
use reqwest::Client as HttpClient;
use serde::{Deserialize, Serialize};
use tauri::State;

/// Verify a download token for paid pack access
#[tauri::command]
pub async fn verify_download_token(token: String, pack_id: String) -> Result<bool, String> {
    let parts: Vec<&str> = token.split(':').collect();
    if parts.len() != 2 {
        return Ok(false);
    }
    let session_id = parts[0];
    let expected = generate_download_token(session_id, &pack_id);
    Ok(subtle_equals(&token, &expected))
}

/// Download a pack (checks payment token for paid packs)
#[tauri::command]
pub async fn download_pack_secure(
    pack_id: String,
    download_token: Option<String>,
    state: State<'_, SharedState<AppConfig>>,
) -> Result<String, String> {
    let config = state.read().await;
    let http_client = HttpClient::new();

    // Fetch index to find pack
    let index = fetch_index_impl(&config.registry_url)
        .await
        .map_err(|e| format!("Failed to fetch index: {}", e))?;

    let entry = index
        .packs
        .iter()
        .find(|p| p.id == pack_id)
        .ok_or_else(|| format!("Pack not found: {}", pack_id))?;

    // Check if pack is paid
    if let Some(price) = entry.price_usd {
        if price > 0.0 {
            let token = download_token.ok_or("Paid pack requires download token")?;
            let valid = verify_download_token(token, pack_id.clone()).await?;
            if !valid {
                return Err("Invalid or expired download token".into());
            }
        }
    }

    // Download from URL
    let response = http_client
        .get(&entry.download_url)
        .timeout(std::time::Duration::from_secs(60))
        .send()
        .await;

    match response {
        Ok(resp) if resp.status().is_success() => {
            let pack_json = resp
                .text()
                .await
                .map_err(|e| format!("Failed to read pack: {}", e))?;
            Ok(pack_json)
        }
        _ => {
            // Fallback: try local
            let local_path =
                std::path::PathBuf::from("packs").join(format!("{}.promptpack", pack_id));
            if local_path.exists() {
                let pack_json = tokio::fs::read_to_string(&local_path)
                    .await
                    .map_err(|e| format!("Failed to read local pack: {}", e))?;
                Ok(pack_json)
            } else {
                Err("Pack download failed".into())
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RegistryIndex {
    pub version: u32,
    pub updated_at: String,
    pub packs: Vec<PackInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PackInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub tags: Vec<String>,
    pub download_url: String,
    pub signature: String,
    pub price_usd: Option<f64>,
    pub created_at: String,
    pub updated_at: String,
}

async fn fetch_index_impl(registry_url: &str) -> AnyhowResult<RegistryIndex> {
    let http_client = HttpClient::new();
    let response = http_client
        .get(registry_url)
        .timeout(std::time::Duration::from_secs(30))
        .send()
        .await?;

    let index = response.json::<RegistryIndex>().await?;
    Ok(index)
}

fn subtle_equals(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut result = 0u8;
    for (ca, cb) in a.bytes().zip(b.bytes()) {
        result |= ca ^ cb;
    }
    result == 0
}

fn generate_download_token(session_id: &str, pack_id: &str) -> String {
    use hmac::{Hmac, KeyInit, Mac};
    use sha2::Sha256;

    let secret = std::env::var("STRIPE_DOWNLOAD_SECRET")
        .unwrap_or_else(|_| "dev-secret-change-in-production".to_string());

    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).unwrap();
    mac.update(format!("{}:{}", session_id, pack_id).as_bytes());
    let result = mac.finalize();
    let code = hex::encode(result.into_bytes());
    format!("{}:{}", session_id, code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_download_token_generation() {
        let token1 = generate_download_token("sess_123", "pack_abc");
        let token2 = generate_download_token("sess_123", "pack_abc");
        assert_eq!(token1, token2);

        let token3 = generate_download_token("sess_456", "pack_abc");
        assert_ne!(token1, token3);
    }

    #[test]
    fn test_subtle_equals() {
        assert!(subtle_equals("abc", "abc"));
        assert!(!subtle_equals("abc", "abd"));
        assert!(!subtle_equals("abc", "abcd"));
    }
}
