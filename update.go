package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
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

func update(w http.ResponseWriter, mode, body string) {
	fail := func() {
		http.Error(w, "Não foi possível verificar a atualização. Tente novamente mais tarde.", 502)
	}
	if repo == "" || !validTag(version) {
		http.Error(w, "Canal de atualização ainda não configurado.", 503)
		return
	}
	res, err := client.Get("https://api.github.com/repos/" + repo + "/releases/latest")
	if err != nil {
		fail()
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
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&rel) != nil || !validTag(rel.Tag) {
		fail()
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
	fail()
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
