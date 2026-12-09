package main

import (
	"testing"
	"time"
)

func TestBuildServerHasReadHeaderTimeout(t *testing.T) {
	srv := buildServer(":8080")
	if srv.ReadHeaderTimeout != 5*time.Second {
		t.Fatalf("expected ReadHeaderTimeout=5s, got %v", srv.ReadHeaderTimeout)
	}
}
