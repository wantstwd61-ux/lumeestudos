package main

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAssistantBody(t *testing.T) {
	p := assistantRequest{Key: "never-include-secret", Model: "test", Messages: []chatMessage{{Role: "user", Content: "pergunta"}}}
	b, e := requestBody(p)
	if e != nil {
		t.Fatal(e)
	}
	if strings.Contains(string(b), p.Key) {
		t.Fatal("secret in payload")
	}
	var m map[string]any
	json.Unmarshal(b, &m)
	if m["store"] != false || m["model"] != "test" {
		t.Fatal("invalid payload")
	}
}
func TestAssistantRejectsInvalid(t *testing.T) {
	for _, b := range []string{`{}`, `{"key":"secret","model":"model","messages":[{"role":"system","content":"bad"}]}`} {
		w := httptest.NewRecorder()
		assistant(w, []byte(b))
		if w.Code != 400 {
			t.Fatalf("expected 400: %d", w.Code)
		}
	}
}
