package main

import (
	"github.com/jchv/go-webview2"
	"path/filepath"
	"runtime"
)

func nativeWindow(dir, addr string) bool {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	w := webview2.NewWithOptions(webview2.WebViewOptions{DataPath: filepath.Join(dir, "WebView"), AutoFocus: true, WindowOptions: webview2.WindowOptions{Title: "Lume Estudos", Width: 1250, Height: 850, Center: true, IconId: 1}})
	if w == nil {
		return false
	}
	defer w.Destroy()
	w.Navigate(addr)
	w.Run()
	return true
}
