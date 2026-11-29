package com.nitido.gpu

object Hint {
    fun next(gpuReady: Boolean, benchmarkRunning: Boolean, thermalStatus: Int): String = when {
        !gpuReady -> "OpenGL ES 3.0 não foi inicializado. Confira a compatibilidade gráfica do aparelho."
        thermalStatus >= 4 -> "Temperatura elevada: a qualidade foi reduzida para proteger o aparelho."
        benchmarkRunning -> "Benchmark em execução. Mantenha o Nítido em primeiro plano até concluir."
        thermalStatus >= 2 -> "O Android informou carga térmica moderada. A qualidade adaptativa pode reduzir a resolução da prévia."
        else -> "Motor Pro ativo na prévia do Nítido. O ajuste não altera outros aplicativos ou jogos."
    }
}
