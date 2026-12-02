package main

import (
	"fmt"
	"net/http"
)

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"status":"ok"}`)
	})
	mux.HandleFunc("GET /api/v1/metrics", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `[]`)
	})
	mux.HandleFunc("POST /api/v1/metrics", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusCreated)
	})
	// Seeded orphan endpoint: never called by any web consumer
	mux.HandleFunc("GET /api/v1/metrics/legacy-dump", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"legacy":true}`)
	})
	_ = http.ListenAndServe(":8080", mux)
}
