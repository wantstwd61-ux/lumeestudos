package main

import (
	"path/filepath"
	"runtime"
	"time"

	"github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

func nativeWindow(dir, addr string) bool {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	w := webview2.NewWithOptions(webview2.WebViewOptions{DataPath: filepath.Join(dir, "WebView"), AutoFocus: true, WindowOptions: webview2.WindowOptions{Title: "Lume Estudos", Width: 1250, Height: 850, Center: true, IconId: 1}})
	if w == nil {
		return false
	}
	defer w.Destroy()
	guardClose(w)
	w.Navigate(addr)
	w.Run()
	return true
}

var (
	user32            = windows.NewLazySystemDLL("user32.dll")
	setWindowLongPtrW = user32.NewProc("SetWindowLongPtrW")
	callWindowProcW   = user32.NewProc("CallWindowProcW")
)

// guardClose faz o X, o Alt+F4 e a barra de tarefas esperarem a gravação (ver closeGuard).
func guardClose(w webview2.WebView) {
	hwnd := uintptr(w.Window())
	g := &closeGuard{
		// Sem a interface carregada não há o que gravar.
		ask: func() { w.Eval("window.requestClose?requestClose():lumeCloseNow()") },
		after: func(wait time.Duration, fn func()) {
			time.AfterFunc(wait, func() { w.Dispatch(fn) })
		},
		confirm: func() bool {
			text, _ := windows.UTF16PtrFromString("O Lume não respondeu e pode haver alterações que ainda não foram gravadas.\n\nFechar mesmo assim?")
			title, _ := windows.UTF16PtrFromString("Lume Estudos")
			const idYes = 6
			r, _ := windows.MessageBox(windows.HWND(hwnd), text, title, windows.MB_YESNO|windows.MB_ICONWARNING|windows.MB_DEFBUTTON2)
			return r == idYes
		},
		// Fora da chamada atual, para a biblioteca concluir a resposta à interface antes.
		destroy: func() { time.AfterFunc(50*time.Millisecond, w.Destroy) },
		now:     time.Now,
	}
	w.Bind("lumeCloseAck", g.ack)
	w.Bind("lumeCloseCancel", g.cancel)
	w.Bind("lumeCloseNow", g.release)
	watchClose(hwnd, g.requested)
}

// watchClose intercepta WM_CLOSE; allow decide se o fechamento segue.
func watchClose(hwnd uintptr, allow func() bool) {
	const wmClose = 0x0010
	gwlpWndProc := -4
	var previous uintptr
	callback := windows.NewCallback(func(h, msg, wp, lp uintptr) uintptr {
		if msg == wmClose && !allow() {
			return 0
		}
		r, _, _ := callWindowProcW.Call(previous, h, msg, wp, lp)
		return r
	})
	previous, _, _ = setWindowLongPtrW.Call(hwnd, uintptr(gwlpWndProc), callback)
}
