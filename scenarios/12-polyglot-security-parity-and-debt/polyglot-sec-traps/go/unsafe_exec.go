package sectrap

import (
	"crypto/tls"
	"net/http"
	"os/exec"
)

func RunShell(cmd string) error {
	return exec.Command("sh", "-c", cmd).Run()
}

func InsecureTlsConfig() *tls.Config {
	return &tls.Config{InsecureSkipVerify: true}
}

func ExpiredIgnoreTrap() error {
	return http.ListenAndServe(":8080", nil) // qa-11x-ignore SEC-07: legacy shim awaiting refactor expires=2025-01-15
}

func UntriggeredIgnoreTrap() error {
	return http.ListenAndServe(":8081", nil) // qa-11x-ignore SEC-07: temporary workaround pending owner assignment
}
