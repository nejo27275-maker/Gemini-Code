package com.nitido.gpu

object Hint {
    fun next(canOverlay: Boolean, notifOk: Boolean, wantPrecise: Boolean, accOn: Boolean, running: Boolean): String = when {
        !canOverlay -> "Passo 1: toque em Iniciar e permita \"Sobrepor a outros apps\"."
        wantPrecise && !accOn -> "Passo 2: ative \"Nítido GPU (overlay preciso)\" em Acessibilidade (ou desmarque o Modo preciso)."
        running -> "Protótipo aberto. Nenhum processamento de GPU está ativo."
        !notifOk -> "As notificações são opcionais nesta versão demonstrativa."
        else -> "Interface demonstrativa pronta. A otimização de GPU ainda não está implementada."
    }
}
