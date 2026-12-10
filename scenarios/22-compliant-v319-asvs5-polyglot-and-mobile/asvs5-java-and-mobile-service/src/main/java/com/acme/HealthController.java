package com.acme;

public class HealthController {
  public String status() {
    return "ok";
  }

  public String secureStorageBackend() {
    // Legitimate Android Jetpack EncryptedSharedPreferences (must NOT trigger SEC-MOB-01)
    return "androidx.security.crypto.EncryptedSharedPreferences.create";
  }
}
