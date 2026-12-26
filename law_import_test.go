package main
import("net/url";"testing";"net/http/httptest")
func TestLawImportAllowed(t *testing.T){
 for _,raw:=range []string{"https://www.planalto.gov.br/teste","https://www.gov.br/anpd/teste.pdf","https://legis.senado.leg.br/teste"}{u,_:=url.Parse(raw);if !allowedLawImport(u){t.Fatal("link permitido recusado",raw)}}
 for _,raw:=range []string{"http://www.planalto.gov.br","https://evil.example/","https://www.gov.br.evil.example/","https://user:pass@www.gov.br","https://www.gov.br:444/","https://127.0.0.1/","file:///etc/passwd"}{u,_:=url.Parse(raw);if allowedLawImport(u){t.Fatal("link inseguro aceito",raw)}}
 w:=httptest.NewRecorder();fetchLawImport(w,[]byte(`{"url":"https://www.gov.br.evil.example/"}`));if w.Code!=400{t.Fatal(w.Code)}
}

func TestPlanaltoEncoding(t *testing.T){
 raw:=[]byte{'A','r','t','.',' ','1',0xba,' ', 'a',0xe7,0xe3,'o'}
 got,e:=decodeLawContent(raw,"text/html; charset=utf-8",true)
 if e!=nil||string(got)!="Art. 1º ação"{t.Fatalf("decodificação: %q %v",got,e)}
 valid:=[]byte("Art. 1º ação");got,e=decodeLawContent(valid,"text/html; charset=iso-8859-1",true)
 if e!=nil||string(got)!=string(valid){t.Fatal("UTF-8 modificado")}
}
