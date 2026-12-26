package main

import (
 "testing"
 "strings"
 "net"
)

func TestVersions(t *testing.T) {
	if !newer("v0.10.0", "v0.9.1") || newer("v1.0.0", "v1.0.0") || newer("v0.1.0", "v0.2.0") || validTag("v1.0.0-beta") {
		t.Fatal("versão")
	}
}

func TestUpdateDiagnostics(t *testing.T) {
 if !strings.Contains(metadataError(404,nil),"404") || !strings.Contains(metadataError(429,nil),"429") || !strings.Contains(metadataError(0,&net.DNSError{Err:"not found",Name:"api.github.com"}),"DNS") {t.Fatal("diagnóstico")}
}
