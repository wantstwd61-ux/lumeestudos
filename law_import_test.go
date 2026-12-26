package main
import("net/url";"testing";"net/http/httptest")
func TestLawImportAllowed(t *testing.T){
 for _,raw:=range []string{"https://www.planalto.gov.br/teste","https://www.gov.br/anpd/teste.pdf","https://legis.senado.leg.br/teste"}{u,_:=url.Parse(raw);if !allowedLawImport(u){t.Fatal("link permitido recusado",raw)}}
 for _,raw:=range []string{"http://www.planalto.gov.br","https://evil.example/","https://www.gov.br.evil.example/","https://user:pass@www.gov.br","https://www.gov.br:444/","https://127.0.0.1/","file:///etc/passwd"}{u,_:=url.Parse(raw);if allowedLawImport(u){t.Fatal("link inseguro aceito",raw)}}
 w:=httptest.NewRecorder();fetchLawImport(w,[]byte(`{"url":"https://www.gov.br.evil.example/"}`));if w.Code!=400{t.Fatal(w.Code)}
}
