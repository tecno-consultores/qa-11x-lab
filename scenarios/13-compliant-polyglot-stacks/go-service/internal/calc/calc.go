package calc

import "crypto/sha256"

func SumSha256(data []byte) [32]byte {
	return sha256.Sum256(data)
}
