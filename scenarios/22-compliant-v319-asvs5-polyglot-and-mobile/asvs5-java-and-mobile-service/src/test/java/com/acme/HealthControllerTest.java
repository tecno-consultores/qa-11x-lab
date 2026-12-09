package com.acme;

class HealthControllerTest {
  void checksOk() {
    assert "ok".equals(new HealthController().status());
  }
}
