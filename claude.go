package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

// claudeCode usa o Claude Code oficial instalado pela pessoa. O Lume só executa o
// programa: não recebe, não lê e não grava a senha, os tokens ou os arquivos de login dele.
type claudeCode struct {
	mu      sync.Mutex
	work    string // pasta vazia, separada da base de estudos
	path    string
	pending bool
	status  string
	find    func() string
	login   func(path, dir string) error
}
type claudeAuth struct {
	LoggedIn   bool   `json:"loggedIn"`
	AuthMethod string `json:"authMethod"`
}

func newClaude(dir string) *claudeCode {
	// A integração anterior foi retirada; as credenciais dela não têm mais uso.
	_ = os.Remove(filepath.Join(dir, "chatgpt-credentials.dat"))
	return &claudeCode{work: filepath.Join(dir, "claude"), find: findClaude, login: claudeLogin}
}

func claudeCandidates(env func(string) string) []string {
	home := env("USERPROFILE")
	list := []string{}
	add := func(root string, parts ...string) {
		if root != "" {
			list = append(list, filepath.Join(append([]string{root}, parts...)...))
		}
	}
	add(home, ".local", "bin", "claude.exe")
	add(env("LOCALAPPDATA"), "Microsoft", "WinGet", "Links", "claude.exe")
	add(env("APPDATA"), "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")
	return list
}

// O aplicativo de conversa Claude para Windows também se chama claude.exe e não serve aqui.
func desktopApp(path string) bool {
	p := strings.ToLower(path)
	return strings.Contains(p, "anthropicclaude") || strings.Contains(p, "windowsapps")
}
func findClaude() string {
	if runtime.GOOS == "windows" {
		for _, p := range claudeCandidates(os.Getenv) {
			if s, e := os.Stat(p); e == nil && !s.IsDir() {
				return p
			}
		}
	}
	p, e := exec.LookPath("claude")
	if e != nil || !filepath.IsAbs(p) || desktopApp(p) {
		return ""
	}
	// Um .cmd passaria os argumentos pelo cmd.exe; só o executável é aceito.
	if runtime.GOOS == "windows" && !strings.EqualFold(filepath.Ext(p), ".exe") {
		return ""
	}
	return p
}

type limitedBuffer struct {
	b    []byte
	full bool
}

func (l *limitedBuffer) Write(p []byte) (int, error) {
	if room := 16<<20 - len(l.b); len(p) > room {
		l.full = true
		l.b = append(l.b, p[:room]...)
	} else {
		l.b = append(l.b, p...)
	}
	return len(p), nil
}
func (c *claudeCode) run(ctx context.Context, path, stdin string, args ...string) (stdout, stderr string, e error) {
	if e = os.MkdirAll(c.work, 0700); e != nil {
		return
	}
	cmd := exec.CommandContext(ctx, path, args...)
	cmd.Dir = c.work
	cmd.Stdin = strings.NewReader(stdin)
	cmd.WaitDelay = 5 * time.Second
	hideConsole(cmd)
	var out, err limitedBuffer
	cmd.Stdout, cmd.Stderr = &out, &err
	e = cmd.Run()
	if out.full {
		return "", "", errors.New("Resposta maior que o limite.")
	}
	return string(out.b), string(err.b), e
}
func (c *claudeCode) auth() (path string, a claudeAuth, e error) {
	path = c.find()
	if path == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	// Sem login o comando termina com código 1, mas ainda responde em JSON.
	out, _, _ := c.run(ctx, path, "", "auth", "status")
	if json.Unmarshal([]byte(out), &a) != nil {
		e = errors.New("O Claude Code não respondeu como esperado. Atualize-o e tente novamente.")
	}
	return
}
func (c *claudeCode) view() map[string]any {
	path, a, e := c.auth()
	c.mu.Lock()
	defer c.mu.Unlock()
	status := c.status
	if e != nil {
		status = e.Error()
	}
	return map[string]any{"installed": path != "", "connected": a.LoggedIn, "plan": a.LoggedIn && (a.AuthMethod == "claude.ai" || a.AuthMethod == "oauth_token"), "pending": c.pending, "status": status}
}

// begin abre a tela de login do próprio Claude Code, em janela separada.
func (c *claudeCode) begin() error {
	path := c.find()
	if path == "" {
		return errors.New("Claude Code não encontrado. Instale-o e clique em Verificar novamente.")
	}
	if e := os.MkdirAll(c.work, 0700); e != nil {
		return errors.New("Não foi possível preparar a pasta do assistente.")
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.pending {
		return errors.New("A janela de login do Claude Code já está aberta.")
	}
	c.pending = true
	c.status = "Conclua o login na janela do Claude Code e no navegador."
	go func() {
		e := c.login(path, c.work)
		c.mu.Lock()
		defer c.mu.Unlock()
		c.pending = false
		c.status = ""
		if e != nil {
			c.status = "O login não foi concluído. Tente novamente."
		}
	}()
	return nil
}
func (c *claudeCode) route(w http.ResponseWriter, mode string) {
	switch mode {
	case "claude-status":
	case "claude-login":
		if e := c.begin(); e != nil {
			http.Error(w, e.Error(), 400)
			return
		}
	default:
		http.Error(w, "Rota inválida.", 404)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(c.view())
}
