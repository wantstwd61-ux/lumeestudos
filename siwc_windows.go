package main

import (
	"golang.org/x/sys/windows"
	"unsafe"
)

func protectSIWC(b []byte) ([]byte, error)   { return dpapiSIWC(b, true) }
func unprotectSIWC(b []byte) ([]byte, error) { return dpapiSIWC(b, false) }
func dpapiSIWC(b []byte, encrypt bool) ([]byte, error) {
	var in, out windows.DataBlob
	if len(b) > 0 {
		in.Size = uint32(len(b))
		in.Data = &b[0]
	}
	var e error
	if encrypt {
		e = windows.CryptProtectData(&in, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out)
	} else {
		e = windows.CryptUnprotectData(&in, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out)
	}
	if e != nil {
		return nil, e
	}
	defer windows.LocalFree(windows.Handle(uintptr(unsafe.Pointer(out.Data))))
	return append([]byte(nil), unsafe.Slice(out.Data, int(out.Size))...), nil
}
