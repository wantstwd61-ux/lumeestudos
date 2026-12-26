package main

import (
 "testing"
 "strings"
 "net"
 "net/http"
 "net/url"
 "io"
 "crypto/sha256"
 "fmt"
 "encoding/json"
)

func TestVersions(t *testing.T) {
	if !newer("v0.10.0", "v0.9.1") || newer("v1.0.0", "v1.0.0") || newer("v0.1.0", "v0.2.0") || validTag("v1.0.0-beta") {
		t.Fatal("versão")
	}
}

func TestUpdateDiagnostics(t *testing.T) {
 if !strings.Contains(metadataError(404,nil),"404") || !strings.Contains(metadataError(429,nil),"429") || !strings.Contains(metadataError(0,&net.DNSError{Err:"not found",Name:"api.github.com"}),"DNS") {t.Fatal("diagnóstico")}
}

type simulatedUpdateTransport func(*http.Request)(*http.Response,error)
func (f simulatedUpdateTransport) RoundTrip(r *http.Request)(*http.Response,error){return f(r)}
func updateTestResponse(status int,body string)*http.Response{return &http.Response{StatusCode:status,Body:io.NopCloser(strings.NewReader(body)),Header:make(http.Header)}}
func testRelease(repository string) updateRelease {
 return updateRelease{Tag:"v0.9.1",Assets:[]updateAsset{{Name:installerName,Size:3,Digest:fmt.Sprintf("sha256:%x",sha256.Sum256([]byte("abc"))),URL:"https://github.com/"+repository+"/releases/download/v0.9.1/"+installerName}}}
}
func TestManifestWithoutAPI(t *testing.T){
 repository:="owner/repo";manifest,_:=json.Marshal(testRelease(repository));calls:=0
 c:=&http.Client{Transport:simulatedUpdateTransport(func(r *http.Request)(*http.Response,error){
  calls++;if r.URL.Host=="api.github.com"{t.Fatal("API não deveria ser consultada")}
  if r.URL.String()!="https://github.com/owner/repo/releases/latest/download/lume-update.json" {t.Fatal(r.URL)}
  if r.Header.Get("Authorization")!=""{t.Fatal("credenciais indevidas")}
  return updateTestResponse(200,string(manifest)),nil
 })}
 rel,e:=fetchUpdateRelease(c,repository,"v0.9.0");if e!=nil||rel.Tag!="v0.9.1"||calls!=1{t.Fatal(rel,e,calls)}
}
func TestManifestFallback(t *testing.T){
 repository:="owner/repo";manifest,_:=json.Marshal(testRelease(repository));calls:=0
 for _,firstStatus:=range []int{403,404,200}{
  calls=0
  c:=&http.Client{Transport:simulatedUpdateTransport(func(r *http.Request)(*http.Response,error){
   calls++;if r.URL.Host=="github.com"{return updateTestResponse(firstStatus,"invalid"),nil}
   if r.URL.Host!="api.github.com"{t.Fatal(r.URL)}
   return updateTestResponse(200,string(manifest)),nil
  })}
  rel,e:=fetchUpdateRelease(c,repository,"v0.9.0");if e!=nil||rel.Tag!="v0.9.1"||calls!=2{t.Fatal(rel,e,calls)}
 }
}
func TestBothChannelsBlocked(t *testing.T){
 c:=&http.Client{Transport:simulatedUpdateTransport(func(r *http.Request)(*http.Response,error){return updateTestResponse(403,"blocked"),nil})}
 _,e:=fetchUpdateRelease(c,"owner/repo","v0.9.0");if e==nil||!strings.Contains(e.Error(),"403")||!strings.Contains(e.Error(),"manual"){t.Fatal(e)}
}
func TestUpdateIntegrity(t *testing.T){
 rel:=testRelease("owner/repo");a,ok:=releaseAsset(rel,"owner/repo");if !ok{t.Fatal("fixture")}
 if b,e:=verifiedInstaller(strings.NewReader("abc"),a);e!=nil||string(b)!="abc"{t.Fatal(e)}
 for _,bad:=range []string{"abd","ab","abcd"}{if _,e:=verifiedInstaller(strings.NewReader(bad),a);e==nil{t.Fatal("integridade não validada")}}
 bad:=rel;bad.Assets[0].URL="https://example.com/Instalar-Lume.exe";if _,ok=releaseAsset(bad,"owner/repo");ok{t.Fatal("destino indevido")}
 bad=testRelease("owner/repo");bad.Assets[0].Digest="sha256:abc";if _,ok=releaseAsset(bad,"owner/repo");ok{t.Fatal("hash inválido")}
 for _,raw:=range []string{"https://release-assets.githubusercontent.com/a","https://github.com/a","http://github.com/a","https://github.com.evil.example/a"}{
  u,_:=url.Parse(raw);err:=updateRedirect(&http.Request{URL:u},nil);if (raw=="https://release-assets.githubusercontent.com/a"||raw=="https://github.com/a")!=(err==nil){t.Fatal(raw,err)}
 }
}
