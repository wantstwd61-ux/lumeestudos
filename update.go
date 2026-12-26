package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"
)

var repo, version string
var installing sync.Mutex
var client = http.Client{Timeout: 3 * time.Minute}
var updateMetadataClient = http.Client{Timeout: 20 * time.Second}

func metadataError(status int, err error) string {
 if err != nil {
  var dns *net.DNSError
  if errors.As(err,&dns) { return "Não foi possível localizar api.github.com (DNS). Confira a conexão e o acesso ao GitHub no navegador." }
  var netErr net.Error
  if errors.As(err,&netErr) && netErr.Timeout() { return "Tempo de resposta do GitHub esgotado. Tente novamente ou abra a página de releases." }
  return "Falha de conexão com api.github.com. Confira o acesso ao GitHub no navegador."
 }
 if status==403 || status==429 { return fmt.Sprintf("GitHub recusou ou limitou a consulta (HTTP %d). Tente mais tarde.",status) }
 if status==404 { return "GitHub não encontrou a release pública (HTTP 404). Confira o endereço na página de releases." }
 return fmt.Sprintf("Consulta ao GitHub falhou (HTTP %d).",status)
}

func update(w http.ResponseWriter, mode, body string) {
	fail := func() {
		http.Error(w, "Não foi possível verificar a atualização. Tente novamente mais tarde.", 502)
	}
	if repo == "" || !validTag(version) {
		http.Error(w, "Canal de atualização ainda não configurado.", 503)
		return
	}
	req, err := http.NewRequest("GET", "https://api.github.com/repos/" + repo + "/releases/latest", nil)
	if err != nil { fail(); return }
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "LumeEstudos/"+version)
	res, err := updateMetadataClient.Do(req)
	if err != nil {
		http.Error(w, metadataError(0,err),502)
		return
	}
	defer res.Body.Close()
	var rel struct {
		Tag    string `json:"tag_name"`
		Assets []struct {
			Name, Digest string
			Size         int64
			URL          string `json:"browser_download_url"`
		}
	}
	if res.StatusCode != 200 {
		http.Error(w,metadataError(res.StatusCode,nil),502)
		return
	}
	if json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&rel) != nil || !validTag(rel.Tag) {
		http.Error(w,"Resposta do GitHub inválida ou versão não reconhecida.",502)
		return
	}
	if !newer(rel.Tag, version) {
		fmt.Fprint(w, "current")
		return
	}
	for _, a := range rel.Assets {
		if a.Name != "Instalar-Lume.exe" || a.Size <= 0 || a.Size > 128<<20 || a.URL != "https://github.com/"+repo+"/releases/download/"+rel.Tag+"/"+a.Name {
			continue
		}
		if mode == "updates" {
			fmt.Fprint(w, rel.Tag)
			return
		}
		var tag string
		if json.Unmarshal([]byte(body), &tag) != nil || tag != rel.Tag || !installing.TryLock() {
			fail()
			return
		}
		started := false
		defer func() {
			if !started {
				installing.Unlock()
			}
		}()
		r, e := client.Get(a.URL)
		if e != nil {
			fail()
			return
		}
		defer r.Body.Close()
		buf, e := io.ReadAll(io.LimitReader(r.Body, a.Size+1))
		if e != nil || r.StatusCode != 200 || int64(len(buf)) != a.Size || fmt.Sprintf("sha256:%x", sha256.Sum256(buf)) != a.Digest {
			fail()
			return
		}
		dir, e := os.MkdirTemp("", "Lume-")
		if e != nil {
			fail()
			return
		}
		path := filepath.Join(dir, a.Name)
		if os.WriteFile(path, buf, 0700) != nil || exec.Command(path).Start() != nil {
			os.RemoveAll(dir)
			fail()
			return
		}
		started = true
		fmt.Fprint(w, "started")
		go func() { time.Sleep(time.Second); os.Exit(0) }()
		return
	}
	http.Error(w,"A release não contém um instalador Windows válido.",502)
}
func parseTag(s string) (n [3]int, ok bool) {
	_, err := fmt.Sscanf(s, "v%d.%d.%d", &n[0], &n[1], &n[2])
	return n, err == nil && n[0] >= 0 && n[1] >= 0 && n[2] >= 0 && fmt.Sprintf("v%d.%d.%d", n[0], n[1], n[2]) == s
}
func validTag(s string) bool { _, ok := parseTag(s); return ok }
func newer(a, b string) bool {
	x, _ := parseTag(a)
	y, _ := parseTag(b)
	for i := range x {
		if x[i] != y[i] {
			return x[i] > y[i]
		}
	}
	return false
}
