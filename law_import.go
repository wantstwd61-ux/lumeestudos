package main

import (
 "encoding/base64"
 "encoding/json"
 "fmt"
 "io"
 "net/http"
 "net/url"
 "strings"
 "time"

 "golang.org/x/net/html/charset"
)

var lawImportHosts = map[string]bool{
 "planalto.gov.br":true, "www.planalto.gov.br":true,
 "www.gov.br":true, "anpd.gov.br":true, "www.anpd.gov.br":true,
 "www2.camara.leg.br":true, "www.camara.leg.br":true,
 "legis.senado.leg.br":true, "www.senado.leg.br":true,
 "www.in.gov.br":true, "in.gov.br":true,
}
func allowedLawImport(u *url.URL) bool {
 return u!=nil && u.Scheme=="https" && u.Port()=="" && u.User==nil && lawImportHosts[strings.ToLower(u.Hostname())] && u.Opaque==""
}
type lawImportResult struct {
 URL string `json:"url"`
 Kind string `json:"kind"`
 Content string `json:"content"`
}
func fetchLawImport(w http.ResponseWriter,b []byte) {
 var p struct{URL string}
 if len(b)>8192 || json.Unmarshal(b,&p)!=nil {http.Error(w,"Link inválido.",400);return}
 u,e:=url.Parse(strings.TrimSpace(p.URL))
 if e!=nil || !allowedLawImport(u) {http.Error(w,"Use um link HTTPS oficial do Planalto, gov.br, Câmara, Senado ou Diário Oficial.",400);return}
 c:=http.Client{Timeout:45*time.Second, CheckRedirect:func(r *http.Request, via []*http.Request)error{
  if !allowedLawImport(r.URL)||len(via)>=5{return fmt.Errorf("destino não permitido")}
  return nil
 }}
 req,e:=http.NewRequest("GET",u.String(),nil)
 if e!=nil {http.Error(w,"Link inválido.",400);return}
 req.Header.Set("User-Agent","LumeEstudos/0.7.0")
 req.Header.Set("Accept","text/html,application/pdf,text/plain")
 res,e:=c.Do(req)
 if e!=nil {http.Error(w,"Não foi possível acessar a fonte oficial. Confira o link e a conexão.",502);return}
 defer res.Body.Close()
 if res.StatusCode!=200 {http.Error(w,fmt.Sprintf("Fonte oficial retornou HTTP %d.",res.StatusCode),502);return}
 const limit=16<<20
 raw,e:=io.ReadAll(io.LimitReader(res.Body,limit+1))
 if e!=nil || len(raw)>limit {http.Error(w,"Arquivo incompleto ou maior que 16 MB.",502);return}
 result:=lawImportResult{URL:res.Request.URL.String(),Kind:"html"}
 ct:=strings.ToLower(res.Header.Get("Content-Type"))
 if strings.HasPrefix(string(raw),"%PDF-"){
  result.Kind="pdf";result.Content=base64.StdEncoding.EncodeToString(raw)
 }else{
  if !strings.Contains(ct,"html")&&!strings.HasPrefix(ct,"text/plain")&&!strings.Contains(strings.ToLower(string(raw[:min(len(raw),512)])),"<html"){http.Error(w,"A fonte não retornou HTML, texto ou PDF compatível.",415);return}
  if strings.HasPrefix(ct,"text/plain"){result.Kind="text"}
  reader,e:=charset.NewReader(strings.NewReader(string(raw)),res.Header.Get("Content-Type"))
  if e!=nil {http.Error(w,"Codificação inválida.",502);return}
  decoded,e:=io.ReadAll(io.LimitReader(reader,limit+1))
  if e!=nil || len(decoded)>limit {http.Error(w,"Texto incompleto ou maior que 16 MB.",502);return}
  result.Content=string(decoded)
 }
 w.Header().Set("Content-Type","application/json; charset=utf-8")
 json.NewEncoder(w).Encode(result)
}
