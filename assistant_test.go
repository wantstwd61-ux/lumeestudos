package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// O próprio binário de teste faz o papel do Claude Code; nenhuma conta ou rede é usada.
func TestMain(m *testing.M) {
	if mode := os.Getenv("LUME_FAKE_CLAUDE"); mode != "" {
		fakeClaude(mode)
	}
	os.Exit(m.Run())
}
func fakeClaude(mode string) {
	if slices.Equal(os.Args[1:], []string{"auth", "status"}) {
		if mode == "logged-out" {
			os.Stdout.WriteString(`{"loggedIn":false,"authMethod":"none"}`)
			os.Exit(1)
		}
		method := "claude.ai"
		if mode == "api-key" {
			method = "api_key"
		}
		os.Stdout.WriteString(`{"loggedIn":true,"authMethod":"` + method + `","email":"ficticio@example.test"}`)
		os.Exit(0)
	}
	if mode == "old" {
		os.Stderr.WriteString("error: unknown option '--safe-mode'")
		os.Exit(1)
	}
	if mode == "slow" {
		time.Sleep(time.Minute)
	}
	in := make([]byte, 1<<20)
	n, _ := os.Stdin.Read(in)
	dir, _ := os.Getwd()
	inner, _ := json.Marshal(map[string]any{"args": os.Args[1:], "stdin": string(in[:n]), "dir": filepath.Base(dir)})
	out, _ := json.Marshal(map[string]any{"type": "result", "is_error": false, "stop_reason": "end_turn", "api_error_status": nil, "result": string(inner)})
	os.Stdout.Write(out)
	os.Exit(0)
}
func fake(t *testing.T, mode string) *claudeCode {
	t.Setenv("LUME_FAKE_CLAUDE", mode)
	c := newClaude(t.TempDir())
	c.find = func() string { p, _ := os.Executable(); return p }
	return c
}
func ask(ctx context.Context, c *claudeCode, body string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	assistant(ctx, w, []byte(body), c)
	return w
}

func TestAssistantRunsWithoutTools(t *testing.T) {
	c := fake(t, "ok")
	w := ask(context.Background(), c, `{"model":"sonnet","messages":[{"role":"user","content":"primeira"},{"role":"assistant","content":"resposta"},{"role":"user","content":"pergunta com ação"}]}`)
	var got struct {
		Args       []string
		Stdin, Dir string
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &got) != nil {
		t.Fatal(w.Code, w.Body.String())
	}
	i := slices.Index(got.Args, "--tools")
	if i < 0 || got.Args[i+1] != "" || !slices.Contains(got.Args, "--safe-mode") || !slices.Contains(got.Args, "--no-session-persistence") || got.Dir != "claude" {
		t.Fatal("isolamento ausente", got)
	}
	if strings.Contains(strings.Join(got.Args, " "), "pergunta") || !strings.HasSuffix(got.Stdin, "pergunta com ação") || !strings.Contains(got.Stdin, "primeira") {
		t.Fatal("conteúdo no lugar errado", got)
	}
}
func TestAssistantRejectsInvalid(t *testing.T) {
	c := fake(t, "ok")
	for _, b := range []string{`{}`, `{"model":"","messages":[{"role":"system","content":"bad"}]}`, `{"model":"--mcp-config","messages":[{"role":"user","content":"x"}]}`, `{"messages":[{"role":"user","content":" "}]}`, `{"messages":[{"role":"assistant","content":"x"}]}`} {
		if w := ask(context.Background(), c, b); w.Code != 400 {
			t.Fatal(b, w.Code)
		}
	}
	c.find = func() string { return "" }
	if w := ask(context.Background(), c, `{"messages":[{"role":"user","content":"x"}]}`); w.Code != 400 || !strings.Contains(w.Body.String(), "não encontrado") {
		t.Fatal(w.Code, w.Body.String())
	}
}
func TestAssistantFailures(t *testing.T) {
	const body = `{"messages":[{"role":"user","content":"x"}]}`
	if w := ask(context.Background(), fake(t, "old"), body); w.Code != 502 || !strings.Contains(w.Body.String(), "claude update") {
		t.Fatal(w.Code, w.Body.String())
	}
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	if w := ask(ctx, fake(t, "slow"), body); w.Code != 504 {
		t.Fatal(w.Code, w.Body.String())
	}
}
func TestClaudeAnswer(t *testing.T) {
	for out, want := range map[string]string{
		`{"type":"result","is_error":true,"api_error":"no_credential","result":"Not logged in · Please run /login"}`: "Entre novamente",
		`{"type":"result","is_error":true,"api_error_status":429,"result":"You've hit your session limit"}`:          "Limite de uso",
		`{"type":"result","is_error":true,"api_error_status":500,"result":"falha"}`:                                  "falha",
		`{"type":"result","stop_reason":"max_tokens","result":"cortado"}`:                                            "incompleta",
		`{"type":"result","stop_reason":"end_turn","result":" "}`:                                                    "sem texto",
		`texto`: "não concluiu",
	} {
		if v, e := claudeAnswer(out, ""); v != "" || e == nil || !strings.Contains(e.Error(), want) {
			t.Fatal(out, v, e)
		}
	}
}
func TestClaudeStatus(t *testing.T) {
	for mode, want := range map[string][2]bool{"ok": {true, true}, "logged-out": {false, false}, "api-key": {true, false}} {
		v := fake(t, mode).view()
		if v["installed"] != true || v["connected"] != want[0] || v["plan"] != want[1] {
			t.Fatal(mode, v)
		}
		if b, _ := json.Marshal(v); strings.Contains(string(b), "example.test") {
			t.Fatal("dados da conta expostos")
		}
	}
	c := fake(t, "ok")
	c.find = func() string { return "" }
	if v := c.view(); v["installed"] != false || v["connected"] != false {
		t.Fatal(v)
	}
}
func TestClaudeLogin(t *testing.T) {
	c := fake(t, "ok")
	release := make(chan error)
	c.login = func(string, string) error { return <-release }
	if e := c.begin(); e != nil {
		t.Fatal(e)
	}
	if c.begin() == nil || c.view()["pending"] != true {
		t.Fatal("login duplicado")
	}
	release <- errors.New("cancelado")
	for i := 0; c.view()["pending"] == true; i++ {
		if i > 50 {
			t.Fatal("login preso")
		}
		time.Sleep(10 * time.Millisecond)
	}
	if !strings.Contains(c.view()["status"].(string), "não foi concluído") {
		t.Fatal(c.view())
	}
}
func TestClaudeSetup(t *testing.T) {
	dir := t.TempDir()
	old, data := filepath.Join(dir, "chatgpt-credentials.dat"), filepath.Join(dir, "dados.json")
	os.WriteFile(old, []byte("x"), 0600)
	os.WriteFile(data, []byte("{}"), 0600)
	newClaude(dir)
	if _, e := os.Stat(old); !os.IsNotExist(e) {
		t.Fatal("credencial antiga mantida")
	}
	if b, _ := os.ReadFile(data); string(b) != "{}" {
		t.Fatal("base alterada")
	}
	if !desktopApp(`C:\Users\x\AppData\Local\AnthropicClaude\claude.exe`) || desktopApp(`C:\Users\x\.local\bin\claude.exe`) {
		t.Fatal("aplicativo errado")
	}
	if len(claudeCandidates(func(string) string { return "" })) != 0 || len(claudeCandidates(func(k string) string { return k })) != 3 {
		t.Fatal("caminhos")
	}
}
