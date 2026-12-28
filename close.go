package main

import "time"

// Espera pela interface antes de perguntar à pessoa se deve fechar mesmo assim.
const closeAckLimit, closeSaveLimit = 5 * time.Second, 15 * time.Second

// closeGuard decide o que fazer quando a pessoa fecha a janela pelo X.
// A interface grava o que falta e só então libera. Se ela não responder, a pessoa decide.
// Todos os métodos rodam na thread da janela.
type closeGuard struct {
	ask     func()                      // pede à interface para gravar e responder
	after   func(time.Duration, func()) // agenda na thread da janela
	confirm func() bool                 // pergunta nativa: fechar mesmo assim?
	destroy func()                      // pede o fechamento de novo, já liberado
	now     func() time.Time

	allowed, waiting, answered, prompting bool
	turn                                  int
	since                                 time.Time
}

// requested informa se a janela já pode fechar.
func (g *closeGuard) requested() bool {
	if g.allowed {
		return true
	}
	if g.waiting {
		limit := closeAckLimit
		if g.answered {
			limit = closeSaveLimit
		}
		if g.now().Sub(g.since) >= limit {
			g.force()
		}
		return false
	}
	g.waiting, g.answered, g.since = true, false, g.now()
	g.turn++
	turn := g.turn
	g.ask()
	g.after(closeAckLimit, func() {
		if g.waiting && !g.answered && g.turn == turn {
			g.force()
		}
	})
	return false
}
func (g *closeGuard) force() {
	if g.prompting {
		return
	}
	g.prompting = true
	yes := g.confirm()
	g.prompting = false
	if yes || g.allowed {
		g.allowed = true
		g.destroy()
	} else {
		g.waiting = false
	}
}

// Respostas da interface.
func (g *closeGuard) ack()    { g.answered = true }
func (g *closeGuard) cancel() { g.waiting = false }
func (g *closeGuard) release() {
	if g.waiting {
		g.allowed = true
		g.destroy()
	}
}
