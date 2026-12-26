package main

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAssistantBody(t *testing.T) {
	b, e := requestBody(assistantRequest{Model: "test", Messages: []chatMessage{{Role: "user", Content: "pergunta"}}})
	if e != nil {
		t.Fatal(e)
	}
	var m map[string]any
	json.Unmarshal(b, &m)
	if m["store"] != false || m["stream"] != true || m["model"] != "test" || m["max_output_tokens"] != nil {
		t.Fatal("invalid payload")
	}
}
func TestAssistantRejectsInvalid(t *testing.T) {
	for _, b := range []string{`{}`, `{"model":"m","messages":[{"role":"system","content":"bad"}]}`} {
		w := httptest.NewRecorder()
		assistant(w, []byte(b), nil)
		if w.Code != 400 {
			t.Fatal(w.Code)
		}
	}
}
func TestStream(t *testing.T) {
	s := "data: {\"type\":\"response.output_text.delta\",\"delta\":\"Olá\"}\n\ndata: {\"type\":\"response.completed\"}\n"
	v, e := readResponseStream(strings.NewReader(s))
	if e != nil || v != "Olá" {
		t.Fatal(v, e)
	}
	if _, e = readResponseStream(strings.NewReader(strings.Split(s, "data: {\"type\":\"response.completed\"}")[0])); e == nil {
		t.Fatal("incomplete accepted")
	}
}
