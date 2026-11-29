# Modelos 3D no Gemini Code (v0.55.0)

A ferramenta nativa model3d cria arquivos 3D reais localmente, sem instalar bibliotecas extras e sem executar código gerado pelo agente. Basta pedir no chat: "Crie um modelo 3D de um robô simpático, com corpo azul, cabeça redonda, braços e pernas, e exporte em GLB".

## Formatos de saída

- GLB 2.0: recomendado para Blender, Godot e visualizadores glTF; inclui geometria, normais e materiais básicos.
- OBJ + MTL: formato aberto de malha com arquivo separado para materiais e cores.
- STL: malha triangular para ferramentas de impressão 3D; confira escala, espessura, fechamento e orientação antes de imprimir.

## Geometria

Primitivas: cube, sphere, cylinder, cone, torus e plane. Também aceita malha personalizada (mesh) usando listas de vértices e faces. Cada componente aceita nome, posição [x,y,z], rotação em graus [x,y,z], escala positiva [x,y,z] e cor hexadecimal #RRGGBB.

Limites: até 80 objetos, 20.000 vértices e 40.000 triângulos por cena. Saídas existentes não são substituídas; o sistema cria um nome alternativo. Caminhos protegidos, arquivos secretos e acessos de convidado continuam sujeitos às travas padrão.

## Exemplos

- "Faça uma mesa baixa com quatro pernas e tampo de madeira; exporte GLB."
- "Crie uma moeda com um anel e uma estrela no centro em OBJ."
- "Crie um suporte simples para celular e exporte STL; use medidas aproximadas em unidades de cena."
- "Faça um personagem low-poly simples com corpo, cabeça, braços e pernas separados."

## Limites importantes

O recurso é um modelador procedural por componentes geométricos. Não equivale a Blender ou a um sistema de escultura por IA. Não cria automaticamente UVs, texturas pintadas, rigging, animações, topologia profissional, simulação física ou desenho CAD com tolerâncias. STL não armazena materiais/colorização padrão; revise qualquer peça antes de fabricar. O agente pode decompor uma descrição em formas, mas um resultado técnico complexo precisa de revisão num editor 3D.
