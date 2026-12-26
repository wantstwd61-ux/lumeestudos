package main

import (
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "net"
 "net/http"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
 "sync"
 "time"
)

var repo, version string
var installing sync.Mutex
const installerName = "Instalar-Lume.exe"
const manifestName = "lume-update.json"
const maxInstallerSize = 128 << 20

// Both metadata and installer downloads must remain on HTTPS GitHub release hosts.
// No personal access token, account credentials or data from the study database.
func updateRedirect(req *http.Request, via []*http.Request) error {
 if len(via)>=8 || req.URL.Scheme!="https" || req.URL.User!=nil || req.URL.Port()!="" {return errors.New("redirecionamento de atualização recusado")}
 switch strings.ToLower(req.URL.Hostname()) {
 case "github.com","api.github.com","release-assets.githubusercontent.com","objects.githubusercontent.com","github-releases.githubusercontent.com":
  return nil
 }
 return errors.New("destino de atualização não autorizado")
}
var client = http.Client{Timeout: 3 * time.Minute,CheckRedirect:updateRedirect}
var updateMetadataClient = http.Client{Timeout: 20 * time.Second,CheckRedirect:updateRedirect}

type updateAsset struct {
 Name string `json:"name"`
 Digest string `json:"digest"`
 Size int64 `json:"size"`
 URL string `json:"browser_download_url"`
}
type updateRelease struct {
 Tag string `json:"tag_name"`
 Assets []updateAsset `json:"assets"`
}
func metadataError(status int, err error) string {
 if err != nil {
  var dns *net.DNSError
  if errors.As(err,&dns) { return "Não foi possível localizar o GitHub (DNS)." }
  var netErr net.Error
  if errors.As(err,&netErr) && netErr.Timeout() { return "Tempo de resposta do GitHub esgotado." }
  return "Falha de conexão com o GitHub."
 }
 if status==403 || status==429 { return fmt.Sprintf("GitHub recusou ou limitou a consulta (HTTP %d).",status) }
 if status==404 { return "GitHub não encontrou a release ou o manifesto público (HTTP 404)." }
 return fmt.Sprintf("Consulta ao GitHub falhou (HTTP %d).",status)
}
func releaseAsset(rel updateRelease, repository string)(updateAsset,bool){
 if !validTag(rel.Tag){return updateAsset{},false}
 for _,a:=range rel.Assets{
  if a.Name!=installerName||a.Size<=0||a.Size>maxInstallerSize||a.URL!="https://github.com/"+repository+"/releases/download/"+rel.Tag+"/"+installerName||!strings.HasPrefix(a.Digest,"sha256:"){continue}
  h:=strings.TrimPrefix(a.Digest,"sha256:");decoded,e:=hex.DecodeString(h);if e!=nil||len(decoded)!=sha256.Size||h!=strings.ToLower(h){continue}
  return a,true
 }
 return updateAsset{},false
}
func requestRelease(c *http.Client, endpoint, accept, repository, current string, max int64)(updateRelease,error){
 var rel updateRelease
 req,e:=http.NewRequest("GET",endpoint,nil);if e!=nil{return rel,e}
 req.Header.Set("Accept",accept)
 req.Header.Set("User-Agent","LumeEstudos/"+current)
 res,e:=c.Do(req);if e!=nil{return rel,errors.New(metadataError(0,e))}
 defer res.Body.Close()
 if res.StatusCode!=200{return rel,errors.New(metadataError(res.StatusCode,nil))}
 data,e:=io.ReadAll(io.LimitReader(res.Body,max+1))
 if e!=nil||int64(len(data))>max||json.Unmarshal(data,&rel)!=nil{return rel,errors.New("Metadados de atualização inválidos.")}
 if _,ok:=releaseAsset(rel,repository);!ok{return rel,errors.New("A release não contém um instalador Windows com tamanho e SHA-256 válidos.")}
 return rel,nil
}
func fetchUpdateRelease(c *http.Client,repository,current string)(updateRelease,error){
 // Official direct asset URL does not use the rate-limited REST API.
 manifest,e:=requestRelease(c,"https://github.com/"+repository+"/releases/latest/download/"+manifestName,"application/octet-stream",repository,current,32<<10)
 if e==nil{return manifest,nil}
 // Compatibility for older releases or temporarily unavailable manifests.
 rel,apiErr:=requestRelease(c,"https://api.github.com/repos/"+repository+"/releases/latest","application/vnd.github+json",repository,current,2<<20)
 if apiErr==nil{return rel,nil}
 return updateRelease{},fmt.Errorf("Não foi possível consultar os dois canais. Manifesto: %v API: %v Use o link de instalação manual nos Ajustes, ou tente mais tarde.",e,apiErr)
}
func verifiedInstaller(r io.Reader,a updateAsset)([]byte,error){
 buf,e:=io.ReadAll(io.LimitReader(r,a.Size+1))
 if e!=nil||int64(len(buf))!=a.Size||fmt.Sprintf("sha256:%x",sha256.Sum256(buf))!=a.Digest{return nil,errors.New("O tamanho ou SHA-256 do instalador não coincide. Nada foi executado.")}
 return buf,nil
}

func update(w http.ResponseWriter, mode, body string) {
 fail:=func(msg string){http.Error(w,msg,502)}
 if repo==""||!validTag(version){http.Error(w,"Canal de atualização ainda não configurado.",503);return}
 rel,e:=fetchUpdateRelease(&updateMetadataClient,repo,version)
 if e!=nil{fail(e.Error());return}
 if !newer(rel.Tag,version){fmt.Fprint(w,"current");return}
 a,ok:=releaseAsset(rel,repo)
 if !ok{fail("Instalador inválido.");return}
 if mode=="updates"{fmt.Fprint(w,rel.Tag);return}
 var tag string
 if json.Unmarshal([]byte(body),&tag)!=nil||tag!=rel.Tag||!installing.TryLock(){fail("A versão mudou ou já existe uma instalação em andamento. Verifique novamente.");return}
 started:=false
 defer func(){if !started{installing.Unlock()}}()
 r,e:=client.Get(a.URL)
 if e!=nil{fail("Não foi possível baixar o instalador. "+metadataError(0,e));return}
 defer r.Body.Close()
 if r.StatusCode!=200{fail("Não foi possível baixar o instalador. "+metadataError(r.StatusCode,nil));return}
 buf,e:=verifiedInstaller(r.Body,a)
 if e!=nil{fail(e.Error());return}
 dir,e:=os.MkdirTemp("","Lume-")
 if e!=nil{fail("Não foi possível criar a pasta temporária.");return}
 path:=filepath.Join(dir,a.Name)
 if os.WriteFile(path,buf,0700)!=nil||exec.Command(path).Start()!=nil{os.RemoveAll(dir);fail("Não foi possível iniciar o instalador. Use a instalação manual.");return}
 started=true
 fmt.Fprint(w,"started")
 go func(){time.Sleep(time.Second);os.Exit(0)}()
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
  if x[i] != y[i] { return x[i] > y[i] }
 }
 return false
}
