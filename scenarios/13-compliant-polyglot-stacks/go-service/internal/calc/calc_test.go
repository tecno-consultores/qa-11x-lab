package calc

import "testing"

func TestSumSha256(t *testing.T) {
	out := SumSha256([]byte("qa11x"))
	if len(out) != 32 {
		t.Fatalf("unexpected digest length: %d", len(out))
	}
}
