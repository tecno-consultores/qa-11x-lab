package sectrap

import (
	"crypto/tls"
	"os/exec"
)

func RunShell(cmd string) error {
	return exec.Command("sh", "-c", cmd).Run()
}

func InsecureTlsConfig() *tls.Config {
	return &tls.Config{InsecureSkipVerify: true}
}
