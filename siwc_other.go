//go:build !windows

package main

// Unix developer builds use an owner-only file; Windows release uses DPAPI.
func protectSIWC(b []byte) ([]byte, error)   { return b, nil }
func unprotectSIWC(b []byte) ([]byte, error) { return b, nil }
