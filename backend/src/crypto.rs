//! AES-256-GCM encryption for config export/import (same feature as Kiro's
//! secureBackup, ported to a pure-Rust implementation).
//!
//! Format: "DAMENC1" || salt(16) || nonce(12) || ciphertext
//! Key: PBKDF2-HMAC-SHA256(passphrase, salt, 100_000 iters, 32 bytes)

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use pbkdf2::pbkdf2_hmac;
use rand::RngCore;
use sha2::Sha256;

const MAGIC: &[u8] = b"DAMENC1";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;
const ITERATIONS: u32 = 100_000;

fn derive_key(passphrase: &str, salt: &[u8]) -> [u8; KEY_LEN] {
    let mut key = [0u8; KEY_LEN];
    pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), salt, ITERATIONS, &mut key);
    key
}

/// Encrypt plaintext bytes with a passphrase.
pub fn encrypt(plaintext: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    let mut salt = [0u8; SALT_LEN];
    rand::thread_rng().fill_bytes(&mut salt);
    let mut nonce_bytes = [0u8; NONCE_LEN];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);

    let key = derive_key(passphrase, &salt);
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|e| format!("key init: {e}"))?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ct = cipher
        .encrypt(
            nonce,
            Payload {
                msg: plaintext,
                aad: &[],
            },
        )
        .map_err(|e| format!("encrypt: {e}"))?;

    let mut out = Vec::with_capacity(MAGIC.len() + SALT_LEN + NONCE_LEN + ct.len());
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ct);
    Ok(out)
}

/// Decrypt a blob produced by [`encrypt`].
pub fn decrypt(blob: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if blob.len() < MAGIC.len() + SALT_LEN + NONCE_LEN + 16 {
        return Err("blob too short".into());
    }
    if &blob[..MAGIC.len()] != MAGIC {
        return Err("not a DAMENC1 blob".into());
    }
    let salt = &blob[MAGIC.len()..MAGIC.len() + SALT_LEN];
    let nonce_bytes = &blob[MAGIC.len() + SALT_LEN..MAGIC.len() + SALT_LEN + NONCE_LEN];
    let ct = &blob[MAGIC.len() + SALT_LEN + NONCE_LEN..];

    let key = derive_key(passphrase, salt);
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|e| format!("key init: {e}"))?;
    let nonce = Nonce::from_slice(nonce_bytes);
    let pt = cipher
        .decrypt(nonce, Payload { msg: ct, aad: &[] })
        .map_err(|_| "wrong passphrase or corrupted blob".to_string())?;
    Ok(pt)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip() {
        let data = b"hello devin account manager";
        let blob = encrypt(data, "pass123").unwrap();
        let pt = decrypt(&blob, "pass123").unwrap();
        assert_eq!(pt, data);
    }

    #[test]
    fn wrong_passphrase_fails() {
        let blob = encrypt(b"secret", "right").unwrap();
        assert!(decrypt(&blob, "wrong").is_err());
    }

    #[test]
    fn magic_and_layout() {
        let blob = encrypt(b"x", "p").unwrap();
        assert_eq!(&blob[..7], b"DAMENC1");
        assert!(blob.len() >= 7 + 16 + 12 + 16);
    }

    #[test]
    fn garbage_fails_cleanly() {
        assert!(decrypt(b"short", "p").is_err());
        assert!(decrypt(&[b'X'; 60], "p").is_err());
    }
}
