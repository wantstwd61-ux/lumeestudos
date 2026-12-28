package main

import (
	"testing"
	"time"
)

type closeFixture struct {
	closeGuard
	asks, prompts, destroys int
	answer                  bool
	clock                   time.Time
	timers                  []func()
}

func newCloseFixture() *closeFixture {
	f := &closeFixture{clock: time.Unix(0, 0)}
	f.ask = func() { f.asks++ }
	f.after = func(_ time.Duration, fn func()) { f.timers = append(f.timers, fn) }
	f.confirm = func() bool { f.prompts++; return f.answer }
	f.destroy = func() { f.destroys++ }
	f.now = func() time.Time { return f.clock }
	return f
}
func (f *closeFixture) check(t *testing.T, what string, asks, prompts, destroys int, allowed bool) {
	t.Helper()
	if f.asks != asks || f.prompts != prompts || f.destroys != destroys || f.allowed != allowed {
		t.Fatalf("%s: pedidos=%d perguntas=%d fechamentos=%d liberado=%v", what, f.asks, f.prompts, f.destroys, f.allowed)
	}
}
func TestCloseWaitsForSave(t *testing.T) {
	f := newCloseFixture()
	if f.requested() {
		t.Fatal("fechou antes de gravar")
	}
	f.ack()
	f.timers[0]()
	if f.requested() { // segundo clique enquanto grava
		t.Fatal("segundo clique fechou antes de gravar")
	}
	f.check(t, "gravando", 1, 0, 0, false)
	f.release()
	f.check(t, "gravado", 1, 0, 1, true)
	if !f.requested() {
		t.Fatal("não fechou depois de gravar")
	}
}
func TestCloseCancelled(t *testing.T) {
	f := newCloseFixture()
	f.requested()
	f.ack()
	f.cancel()
	f.release() // resposta atrasada não fecha
	f.check(t, "cancelado", 1, 0, 0, false)
	f.requested()
	f.timers[0]() // o prazo do primeiro pedido não vale para o segundo
	f.check(t, "novo pedido", 2, 0, 0, false)
}
func TestCloseWithoutAnswer(t *testing.T) {
	f := newCloseFixture()
	f.requested()
	f.timers[0]()
	f.check(t, "pessoa manteve aberto", 1, 1, 0, false)
	f.answer = true
	f.requested()
	f.timers[1]()
	f.check(t, "pessoa fechou", 2, 2, 1, true)
}
func TestCloseNeverStuck(t *testing.T) {
	// Interface respondeu e travou, ou o aviso do prazo se perdeu: o X volta a perguntar.
	for _, answered := range []bool{true, false} {
		f := newCloseFixture()
		f.answer = true
		f.requested()
		if answered {
			f.ack()
		}
		f.clock = f.clock.Add(closeSaveLimit)
		f.requested()
		f.check(t, "travada", 1, 1, 1, true)
	}
}
func TestCloseSavedDuringPrompt(t *testing.T) {
	f := newCloseFixture()
	f.confirm = func() bool { f.prompts++; f.ack(); f.release(); return false }
	f.requested()
	f.timers[0]()
	if !f.requested() {
		t.Fatal("gravou durante a pergunta e não fechou")
	}
}
