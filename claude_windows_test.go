package main

import (
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/sys/windows"
)

// O login precisa de um console próprio e visível, com entrada e saída ligadas a ele.
func init() {
	if out := os.Getenv("LUME_FAKE_LOGIN"); out != "" {
		var in, console uint32
		e1 := windows.GetConsoleMode(windows.Handle(os.Stdin.Fd()), &in)
		e2 := windows.GetConsoleMode(windows.Handle(os.Stdout.Fd()), &console)
		if len(os.Args) == 3 && os.Args[1] == "auth" && os.Args[2] == "login" && e1 == nil && e2 == nil {
			os.WriteFile(out, []byte("ok"), 0600)
			os.Exit(0)
		}
		os.Exit(3)
	}
}
func TestClaudeLoginConsole(t *testing.T) {
	dir := t.TempDir()
	out := filepath.Join(dir, "resultado")
	t.Setenv("LUME_FAKE_LOGIN", out)
	exe, _ := os.Executable()
	if e := claudeLogin(exe, dir); e != nil {
		t.Fatal(e)
	}
	if b, _ := os.ReadFile(out); string(b) != "ok" {
		t.Fatal("console ausente")
	}
}
