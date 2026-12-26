package main

import "testing"

func TestVersions(t *testing.T) {
	if !newer("v0.10.0", "v0.9.1") || newer("v1.0.0", "v1.0.0") || newer("v0.1.0", "v0.2.0") || validTag("v1.0.0-beta") {
		t.Fatal("versão")
	}
}
