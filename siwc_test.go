package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestAuthURL(t *testing.T) {
	a := &siwcAttempt{client: "dynamic_agent_client", state: "state", nonce: "nonce", verifier: "verify", redirect: "http://127.0.0.1:23232/auth/callback"}
	u, e := url.Parse(authURL("urn:uuid:host", a, false, ""))
	if e != nil {
		t.Fatal(e)
	}
	q := u.Query()
	h := sha256.Sum256([]byte(a.verifier))
	if u.Host != "auth.openai.com" || q.Get("state") != a.state || q.Get("nonce") != a.nonce || q.Get("code_challenge") != base64.RawURLEncoding.EncodeToString(h[:]) || q.Get("agent_name_hint") != "Lume Estudos" || q.Get("redirect_uri") != a.redirect || !shares(q.Get("scope")) {
		t.Fatal("invalid auth query")
	}
	a.client = "oaiapp_test"
	u, _ = url.Parse(authURL("urn:uuid:host", a, true, "account@example.test"))
	q = u.Query()
	if q.Get("client_id") != a.client || q.Has("agent_name_hint") || q.Get("prompt") != "consent" {
		t.Fatal("invalid reconsent query")
	}
}
func TestCredentialViewAndPersistence(t *testing.T) {
	dir := t.TempDir()
	m := newSIWC(dir)
	host := m.data.Host
	if m.storageErr != nil {
		t.Fatal(m.storageErr)
	}
	m.data.Profiles = []siwcProfile{{Client: "test", Subject: "sub", Access: "secret_token_one", Refresh: "secret_token_two", ID: "secret_token_three", Scope: siwcScopes, Expires: time.Now().Add(time.Hour)}}
	m.data.Active = "test"
	if e := m.save(); e != nil {
		t.Fatal(e)
	}
	n := newSIWC(dir)
	if n.storageErr != nil || n.data.Host != host || n.data.Active != "test" {
		t.Fatal("persistence failed")
	}
	b, _ := json.Marshal(n.view())
	if strings.Contains(string(b), "secret_token") || !strings.Contains(string(b), "\"sharing\":true") {
		t.Fatal("invalid credential view")
	}
}
