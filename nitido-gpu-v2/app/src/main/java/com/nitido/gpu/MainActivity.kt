package com.nitido.gpu

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(40, 40, 40, 40)
        }

        val title = TextView(this).apply {
            text = "Nítido GPU\n2.26 — Protótipo"
            textSize = 26f
            gravity = Gravity.CENTER
        }

        val info = TextView(this).apply {
            text = "Esta é uma interface demonstrativa.\n\nA implementação de escala de imagem, shaders e otimização real da GPU ainda não está incluída. Este app não promete aumentar FPS nem alterar o processamento gráfico de outros aplicativos."
            textSize = 16f
            gravity = Gravity.CENTER
            setPadding(0, 24, 0, 24)
        }

        val button = Button(this).apply {
            text = "TESTAR INTERFACE"
            setOnClickListener {
                Toast.makeText(
                    this@MainActivity,
                    "Protótipo carregado. Nenhum processamento de GPU foi iniciado.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }

        box.addView(title)
        box.addView(info)
        box.addView(button)
        setContentView(box)
    }
}
