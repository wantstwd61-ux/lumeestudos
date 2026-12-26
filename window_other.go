//go:build !windows

package main

func nativeWindow(dir, addr string) bool { return false }
