package com.nitido.gpu

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/**
 * Atalho de configurações rápidas para abrir o painel Nítido GPU Pro.
 * Não altera clocks, processos ou configurações gráficas de outros apps.
 */
class NitidoTile : TileService() {
    override fun onStartListening() {
        super.onStartListening()
        refresh()
    }

    override fun onClick() {
        val intent = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

        if (Build.VERSION.SDK_INT >= 34) {
            val pending = PendingIntent.getActivity(
                this,
                2,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            startActivityAndCollapse(pending)
        } else {
            collapseLegacy(intent)
        }
    }

    // Só o onClick chama, e só abaixo da API 34: ali a versão com PendingIntent nem existe, e a com Intent funciona.
    // O lint não enxerga a conferência de versão de quem chama, por isso o aviso é calado só aqui.
    @SuppressLint("StartActivityAndCollapseDeprecated")
    @Suppress("DEPRECATION")
    private fun collapseLegacy(intent: Intent) {
        startActivityAndCollapse(intent)
    }

    private fun refresh() {
        val tile = qsTile ?: return
        tile.state = Tile.STATE_INACTIVE
        tile.label = getString(R.string.tile_label)
        tile.contentDescription = "Abrir painel gráfico Nítido GPU Pro"
        tile.updateTile()
    }
}
