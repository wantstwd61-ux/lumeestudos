package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
)

const siwcIssuer = "https://auth.openai.com"
const siwcResource = "https://api.openai.com/v1"
const siwcScopes = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"

var siwcHTTP = &http.Client{Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

type siwcToken struct {
	Access  string `json:"access_token"`
	Refresh string `json:"refresh_token"`
	ID      string `json:"id_token"`
	Type    string `json:"token_type"`
	Scope   string `json:"scope"`
	Expires int64  `json:"expires_in"`
	Error   string `json:"error"`
}
type siwcProfile struct {
	Client, Subject, Email, Access, Refresh, ID, Scope string
	Expires                                            time.Time
}
type siwcStore struct {
	Host, Active, PendingClient string
	Profiles                    []siwcProfile
}
type siwcAttempt struct {
	state, nonce, verifier, redirect, client string
	expectedSubject                          string
	server                                   *http.Server
}
type siwcModel struct {
	Slug       string `json:"slug"`
	Name       string `json:"display_name"`
	Visibility string `json:"visibility"`
}
type siwcManager struct {
	mu         sync.Mutex
	path       string
	data       siwcStore
	pending    *siwcAttempt
	status     string
	storageErr error
}

func randomURL() string {
	b := make([]byte, 32)
	if _, e := rand.Read(b); e != nil {
		panic(e)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}
func hostID() string {
	b := make([]byte, 16)
	if _, e := rand.Read(b); e != nil {
		panic(e)
	}
	b[6] = b[6]&15 | 64
	b[8] = b[8]&63 | 128
	return fmt.Sprintf("urn:uuid:%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}
func newSIWC(dir string) *siwcManager {
	m := &siwcManager{path: filepath.Join(dir, "chatgpt-credentials.dat")}
	if b, e := os.ReadFile(m.path); e == nil {
		b, e = unprotectSIWC(b)
		if e == nil {
			e = json.Unmarshal(b, &m.data)
		}
		m.storageErr = e
	} else if !os.IsNotExist(e) {
		m.storageErr = e
	}
	if m.storageErr != nil {
		m.status = "Não foi possível ler a conexão protegida deste usuário Windows."
		return m
	}
	if m.data.Host == "" {
		m.data.Host = hostID()
		m.storageErr = m.save()
	}
	return m
}
func (m *siwcManager) save() error {
	b, e := json.Marshal(m.data)
	if e != nil {
		return e
	}
	b, e = protectSIWC(b)
	if e != nil {
		return e
	}
	f, e := os.CreateTemp(filepath.Dir(m.path), ".chatgpt-*")
	if e != nil {
		return e
	}
	name := f.Name()
	defer os.Remove(name)
	if _, e = f.Write(b); e != nil {
		f.Close()
		return e
	}
	if e = f.Sync(); e != nil {
		f.Close()
		return e
	}
	if e = f.Close(); e != nil {
		return e
	}
	return os.Rename(name, m.path)
}
func (m *siwcManager) find(client string) *siwcProfile {
	for i := range m.data.Profiles {
		if m.data.Profiles[i].Client == client {
			return &m.data.Profiles[i]
		}
	}
	return nil
}
func shares(scope string) bool {
	v := strings.Fields(scope)
	for _, s := range v {
		if s == "chatgpt.tokens.use.direct" {
			return true
		}
	}
	return false
}
func (p *siwcProfile) connected() bool { return p != nil && p.Access != "" }
func (m *siwcManager) view() map[string]any {
	m.mu.Lock()
	defer m.mu.Unlock()
	profiles := []map[string]any{}
	for i, p := range m.data.Profiles {
		profiles = append(profiles, map[string]any{"id": p.Client, "label": fmt.Sprintf("%s · Conta %d", p.Email, i+1), "connected": p.connected(), "sharing": p.connected() && shares(p.Scope)})
	}
	p := m.find(m.data.Active)
	return map[string]any{"profiles": profiles, "active": m.data.Active, "connected": p.connected(), "sharing": p.connected() && shares(p.Scope), "pending": m.pending != nil, "status": m.status}
}
func browserOpen(address string) error {
	if runtime.GOOS == "windows" {
		return exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", address).Start()
	}
	return exec.Command("xdg-open", address).Start()
}
func authURL(host string, a *siwcAttempt, reconsent bool, email string) string {
	hash := sha256.Sum256([]byte(a.verifier))
	q := url.Values{"client_id": {a.client}, "ext_agent_host_id": {host}, "response_type": {"code"}, "redirect_uri": {a.redirect}, "scope": {siwcScopes}, "resource": {siwcResource}, "state": {a.state}, "nonce": {a.nonce}, "code_challenge_method": {"S256"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(hash[:])}}
	if a.client == "dynamic_agent_client" {
		q.Set("agent_name_hint", "Lume Estudos")
	} else if email != "" {
		q.Set("login_hint", email)
	}
	if reconsent {
		q.Set("prompt", "consent")
	}
	return siwcIssuer + "/api/accounts/authorize?" + q.Encode()
}
func (m *siwcManager) begin(client string, reconsent bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.storageErr != nil {
		return errors.New("Armazenamento protegido indisponível.")
	}
	if m.pending != nil {
		return errors.New("Já existe uma autorização em andamento.")
	}
	a := &siwcAttempt{state: randomURL(), nonce: randomURL(), verifier: randomURL(), client: client}
	email := ""
	if client == "" {
		a.client = "dynamic_agent_client"
		if m.data.PendingClient != "" {
			a.client = m.data.PendingClient
		}
	} else {
		p := m.find(client)
		if p == nil {
			return errors.New("Conta não encontrada.")
		}
		a.expectedSubject = p.Subject
		email = p.Email
	}
	l, e := net.Listen("tcp4", "127.0.0.1:0")
	if e != nil {
		return errors.New("Não foi possível abrir o retorno local.")
	}
	a.redirect = "http://" + l.Addr().String() + "/auth/callback"
	served := false
	var callbackMu sync.Mutex
	a.server = &http.Server{ReadHeaderTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		if r.Method != "GET" || r.Host != l.Addr().String() || r.URL.Path != "/auth/callback" {
			http.NotFound(w, r)
			return
		}
		q := r.URL.Query()
		if subtle.ConstantTimeCompare([]byte(q.Get("state")), []byte(a.state)) != 1 {
			http.Error(w, "Retorno inválido.", 400)
			return
		}
		callbackMu.Lock()
		if served {
			callbackMu.Unlock()
			http.Error(w, "Retorno já recebido.", 409)
			return
		}
		served = true
		callbackMu.Unlock()
		io.WriteString(w, "Retorno recebido pelo Lume. Volte ao aplicativo para ver o resultado da conexão. Pode fechar esta aba.")
		go m.finish(a, q)
	})}
	m.pending = a
	m.status = "Aguardando autorização no navegador. Volte ao Lume após concluir."
	go a.server.Serve(l)
	go func() {
		time.Sleep(10 * time.Minute)
		m.cancel(a, "Tempo de autorização encerrado. Tente novamente.")
	}()
	if e = browserOpen(authURL(m.data.Host, a, reconsent, email)); e != nil {
		m.pending = nil
		m.status = "Não foi possível abrir o navegador."
		a.server.Close()
		return errors.New(m.status)
	}
	return nil
}
func (m *siwcManager) cancel(a *siwcAttempt, message string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.pending != nil && (a == nil || m.pending == a) {
		m.pending.server.Close()
		m.pending = nil
		m.status = message
	}
}
func tokenRequest(q url.Values) (siwcToken, error) {
	var t siwcToken
	req, e := http.NewRequest("POST", siwcIssuer+"/api/accounts/oauth/token", strings.NewReader(q.Encode()))
	if e != nil {
		return t, e
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	r, e := siwcHTTP.Do(req)
	if e != nil {
		return t, errors.New("Não foi possível conectar ao serviço de autorização.")
	}
	defer r.Body.Close()
	e = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&t)
	if e != nil || r.StatusCode != 200 || t.Access == "" || !strings.EqualFold(t.Type, "Bearer") || t.Expires <= 0 {
		return t, errors.New("A autorização não foi concluída. Verifique a conta e tente novamente.")
	}
	return t, nil
}
func verifiedIdentity(t siwcToken, client, nonce string) (subject, email string, e error) {
	ctx, cancel := context.WithTimeout(oidc.ClientContext(context.Background(), siwcHTTP), 30*time.Second)
	defer cancel()
	provider, e := oidc.NewProvider(ctx, siwcIssuer)
	if e != nil {
		return "", "", e
	}
	token, e := provider.Verifier(&oidc.Config{ClientID: client}).Verify(ctx, t.ID)
	if e != nil || token.Nonce != nonce || token.Subject == "" {
		return "", "", errors.New("Identidade não validada.")
	}
	var claims struct {
		Email    string `json:"email"`
		Verified bool   `json:"email_verified"`
	}
	if e = token.Claims(&claims); e != nil {
		return "", "", e
	}
	if !claims.Verified {
		claims.Email = "Conta ChatGPT"
	}
	return token.Subject, claims.Email, nil
}
func (m *siwcManager) finish(a *siwcAttempt, q url.Values) {
	defer a.server.Close()
	fail := func(s string) { m.cancel(a, s) }
	if q.Get("error") != "" {
		fail("Autorização não concedida. Você pode tentar novamente.")
		return
	}
	if q.Get("code") == "" {
		fail("Código de autorização ausente.")
		return
	}
	client := a.client
	issued := q.Get("client_id")
	if client == "dynamic_agent_client" {
		if issued == "" || issued == "dynamic_agent_client" {
			fail("Registro da conta incompleto.")
			return
		}
		client = issued
	} else if issued != "" && issued != client {
		fail("Registro divergente.")
		return
	}
	m.mu.Lock()
	if m.pending != a {
		m.mu.Unlock()
		return
	}
	if a.expectedSubject == "" {
		m.data.PendingClient = client
		if e := m.save(); e != nil {
			m.mu.Unlock()
			fail("Não foi possível gravar o registro protegido.")
			return
		}
	}
	m.mu.Unlock()
	t, e := tokenRequest(url.Values{"grant_type": {"authorization_code"}, "client_id": {client}, "code": {q.Get("code")}, "code_verifier": {a.verifier}, "redirect_uri": {a.redirect}, "resource": {siwcResource}})
	if e != nil {
		fail(e.Error())
		return
	}
	sub, email, e := verifiedIdentity(t, client, a.nonce)
	if e != nil || a.expectedSubject != "" && sub != a.expectedSubject {
		fail("Não foi possível validar a identidade da conta.")
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.pending != a {
		return
	}
	old := m.data
	old.Profiles = append([]siwcProfile(nil), m.data.Profiles...)
	p := siwcProfile{Client: client, Subject: sub, Email: email, Access: t.Access, Refresh: t.Refresh, ID: t.ID, Scope: t.Scope, Expires: time.Now().Add(time.Duration(t.Expires) * time.Second)}
	if existing := m.find(client); existing != nil {
		if existing.Subject != sub {
			m.pending = nil
			m.status = "Identidade diferente; conexão anterior preservada."
			return
		}
		*existing = p
	} else {
		m.data.Profiles = append(m.data.Profiles, p)
	}
	m.data.Active = client
	m.data.PendingClient = ""
	m.pending = nil
	if e = m.save(); e != nil {
		m.data = old
		m.status = "Não foi possível salvar a conexão protegida."
		return
	}
	m.status = "Conta conectada. Uso do plano " + map[bool]string{true: "permitido.", false: "não autorizado. Ative a permissão para usar a IA."}[shares(p.Scope)]
}
func (m *siwcManager) access() (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := m.find(m.data.Active)
	if !p.connected() || !shares(p.Scope) {
		return "", errors.New("Conecte a conta ChatGPT e autorize o uso do plano no Assistente.")
	}
	if time.Until(p.Expires) > 2*time.Minute {
		return p.Access, nil
	}
	if p.Refresh == "" {
		return "", errors.New("Sessão expirada. Reconecte a conta.")
	}
	t, e := tokenRequest(url.Values{"grant_type": {"refresh_token"}, "client_id": {p.Client}, "refresh_token": {p.Refresh}, "resource": {siwcResource}})
	if e != nil {
		switch t.Error {
		case "invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused":
			p.Access = ""
			p.Refresh = ""
			p.ID = ""
			p.Scope = ""
			_ = m.save()
			return "", errors.New("Sessão expirada ou revogada. Reconecte a conta.")
		}
		return "", e
	}
	// The refresh grant is tied to this recorded client; retain granted scope when omitted.
	if t.Scope != "" {
		p.Scope = t.Scope
	}
	p.Access = t.Access
	if t.Refresh != "" {
		p.Refresh = t.Refresh
	}
	p.Expires = time.Now().Add(time.Duration(t.Expires) * time.Second)
	if e = m.save(); e != nil {
		return "", errors.New("Falha ao salvar a sessão renovada.")
	}
	if !shares(p.Scope) {
		return "", errors.New("Uso do plano não autorizado.")
	}
	return p.Access, nil
}
func (m *siwcManager) logout(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := m.find(id)
	if p == nil {
		return errors.New("Conta não encontrada.")
	}
	revoked := p.Refresh == ""
	if p.Refresh != "" {
		res, e := siwcHTTP.Get(siwcIssuer + "/.well-known/openid-configuration")
		if e == nil {
			var meta struct {
				Revocation string `json:"revocation_endpoint"`
			}
			e = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&meta)
			res.Body.Close()
			u, er := url.Parse(meta.Revocation)
			if e == nil && er == nil && u.Scheme == "https" && u.Host == "auth.openai.com" && u.User == nil {
				q := url.Values{"token": {p.Refresh}, "token_type_hint": {"refresh_token"}, "client_id": {p.Client}}
				rr, e := siwcHTTP.PostForm(meta.Revocation, q)
				if e == nil {
					revoked = rr.StatusCode == 200
					rr.Body.Close()
				}
			}
		}
	}
	p.Access = ""
	p.Refresh = ""
	p.ID = ""
	p.Scope = ""
	p.Expires = time.Time{}
	if e := m.save(); e != nil {
		m.storageErr = e
		return errors.New("Não foi possível apagar a sessão gravada. Revogue o acesso no ChatGPT.")
	}
	m.status = "Conta desconectada."
	if !revoked {
		m.status += " Revogação remota não confirmada. Remova o acesso nos ajustes do ChatGPT."
	}
	return nil
}
func (m *siwcManager) models() (models []siwcModel, e error) {
	token, e := m.access()
	if e != nil {
		return nil, e
	}
	req, _ := http.NewRequest("GET", siwcResource+"/models", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	res, e := siwcHTTP.Do(req)
	if e != nil {
		return nil, errors.New("Falha ao consultar modelos.")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("Não foi possível listar modelos (HTTP %d). Confira a conta e a permissão.", res.StatusCode)
	}
	var catalog struct {
		Models []siwcModel `json:"models"`
	}
	if e = json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&catalog); e != nil {
		return nil, errors.New("Catálogo de modelos inválido.")
	}
	models = []siwcModel{}
	for _, v := range catalog.Models {
		if v.Visibility == "list" && v.Slug != "" {
			models = append(models, v)
		}
	}
	return models, nil
}
func (m *siwcManager) route(w http.ResponseWriter, mode string, b []byte) {
	var q struct {
		ID      string
		Consent bool
	}
	_ = json.Unmarshal(b, &q)
	var e error
	switch mode {
	case "chatgpt-status":
	case "chatgpt-login":
		e = m.begin(q.ID, q.Consent)
	case "chatgpt-cancel":
		m.cancel(nil, "Autorização cancelada.")
	case "chatgpt-select":
		m.mu.Lock()
		if m.pending != nil || m.find(q.ID) == nil {
			e = errors.New("Conta indisponível.")
		} else {
			m.data.Active = q.ID
			e = m.save()
		}
		m.mu.Unlock()
	case "chatgpt-logout":
		m.cancel(nil, "Autorização cancelada.")
		e = m.logout(q.ID)
	case "chatgpt-models":
		var model []siwcModel
		model, e = m.models()
		if e == nil {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(model)
			return
		}
	default:
		http.Error(w, "Rota inválida.", 404)
		return
	}
	if e != nil {
		http.Error(w, e.Error(), 400)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(m.view())
}
