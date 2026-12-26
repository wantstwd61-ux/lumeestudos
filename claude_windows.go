package main

import (
	"errors"
	"os/exec"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

func hideConsole(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
}

// claudeLogin abre "claude auth login" em um console visível e espera a janela fechar.
// os/exec redirecionaria a entrada e a saída, e a pessoa não veria a tela do Claude Code.
func claudeLogin(path, dir string) error {
	app, e := windows.UTF16PtrFromString(path)
	if e != nil {
		return e
	}
	line, e := windows.UTF16PtrFromString(windows.ComposeCommandLine([]string{path, "auth", "login"}))
	if e != nil {
		return e
	}
	cwd, e := windows.UTF16PtrFromString(dir)
	if e != nil {
		return e
	}
	var si windows.StartupInfo
	var pi windows.ProcessInformation
	si.Cb = uint32(unsafe.Sizeof(si))
	if e = windows.CreateProcess(app, line, nil, nil, false, windows.CREATE_NEW_CONSOLE, nil, cwd, &si, &pi); e != nil {
		return e
	}
	defer windows.CloseHandle(pi.Process)
	windows.CloseHandle(pi.Thread)
	if _, e = windows.WaitForSingleObject(pi.Process, windows.INFINITE); e != nil {
		return e
	}
	var code uint32
	if e = windows.GetExitCodeProcess(pi.Process, &code); e != nil {
		return e
	}
	if code != 0 {
		return errors.New("login")
	}
	return nil
}
