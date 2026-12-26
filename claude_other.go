//go:build !windows

package main

import "os/exec"

func hideConsole(*exec.Cmd) {}

// Uso apenas em desenvolvimento; a versão distribuída é a do Windows.
func claudeLogin(path, dir string) error {
	cmd := exec.Command(path, "auth", "login")
	cmd.Dir = dir
	return cmd.Run()
}
