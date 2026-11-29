# Deixar a foto clara — v0.67.0

```bash
gemini-code imagem melhorar foto.jpg                       # mede a foto e escolhe o que fazer
gemini-code imagem melhorar foto.jpg --intensidade forte   # foto bem escura ou bem apagada (ou: leve)
gemini-code imagem ajustar foto.jpg --melhorar --formato feed
```

No chat, mande a foto pelo clipe e peça: "deixa essa foto mais clara".

## O que ele faz

Tudo acontece sem IA, no próprio aparelho, pelo ImageMagick. Antes de mexer, ele mede a foto:

- a luz;
- os pontos mais escuros e mais claros;
- as zonas escuras e claras;
- a cor;
- o granulado, num pedaço do centro em tamanho real.

O que ele faz sai dessas medidas:

| A foto | O que muda |
|---|---|
| **Escura** | O branco desce até o ponto mais claro dela, como abrir o diafragma da câmera. Se houver uma lâmpada acesa, o meio da foto clareia sem estourar a lâmpada. |
| **Com granulado** | Alisa só o que difere menos que o granulado medido; bordas e letras ficam. Isso acontece antes de clarear, porque clarear aumentaria o granulado junto. Numa foto que tinha muito granulado, ele não aplica nitidez, que traria o granulado de volta. |
| **Contraluz** (o rosto escuro contra a janela) | Uma cópia clareada entra só onde a foto é escura. O rosto clareia e a janela fica como estava. |
| **Névoa ou desbotada** | Tira o véu: o preto e o branco de verdade voltam, e a cor volta junto. |
| **Boa** | Quase nada muda: um pouco de cor e de nitidez. |

No fim, ele mede o resultado e mostra o antes e o depois. Por exemplo: `luz média 25% → 53%, granulado 2,9 → 1,0`.

As intensidades são **leve**, **normal** (o padrão) e **forte**.

## Medido

As cenas de teste foram geradas pelo programa: uma paisagem e um retrato, com a versão certa conhecida. Cada uma foi
estragada de quatro jeitos:

- **escura:** 2,5 pontos de diafragma a menos, com granulado de sensor;
- **contraluz:** a parte de baixo 3 pontos mais escura;
- **névoa:** um véu claro por cima;
- **normal:** só um pouco de granulado.

Duas medidas comparam cada resultado com a cena certa:

- **PSNR**, em dB: quanto mais alto, mais perto da cena certa;
- **SSIM**: a semelhança da estrutura, em que 1 é igual.

| Foto | Estragada | A receita fixa de antes | A receita medida (agora) |
|---|---|---|---|
| Paisagem escura | 9,4 dB · 0,59 | 21,3 dB · 0,66 | **25,7 dB · 0,93** |
| Retrato escuro | 10,9 dB · 0,55 | 23,2 dB · 0,54 | **26,6 dB · 0,91** |
| Paisagem em contraluz | 13,4 dB · 0,77 | 13,4 dB · 0,81 | **16,7 dB · 0,81** |
| Retrato em contraluz | 13,0 dB · 0,75 | 13,0 dB · 0,80 | **16,7 dB** · 0,78 |
| Paisagem com névoa | 15,2 dB · 0,96 | 30,2 dB · 0,99 | **35,5 dB** · 0,99 |
| Retrato com névoa | 14,8 dB · 0,91 | **27,0 dB** · 0,98 | 25,4 dB · 0,98 |
| Paisagem boa | 41,0 dB · 0,99 | 35,6 dB · 0,99 | 38,1 dB · 0,98 |
| Retrato bom | 41,1 dB · 0,98 | 32,6 dB · 0,99 | 31,6 dB · 0,97 |

- **Onde ganhou:** na foto escura e no contraluz o ganho é grande. Na névoa, ganhou na paisagem e perdeu um pouco no
  retrato.
- **Na foto boa:** as duas receitas afastam um pouco a foto da original, por causa da nitidez e do contraste.
- **O que é só um teste:** são cenas geradas, não fotos de celular. `tests/clarear.test.js` refaz uma cena assim a cada
  teste e confere três coisas: a foto escura fica mais perto da cena certa do que ficava com a receita fixa, a foto boa
  quase não muda, e no contraluz a parte escura clareia mais que o céu.

## Limites

- **Não inventa o que a câmera não gravou:** a sombra que saiu preta e o céu que estourou não voltam. O modo com IA
  (`--modo ia`) recria a foto, mas pode mudar o que não devia.
- **Textura fina:** numa foto muito escura, alisar o granulado também alisa um pouco a textura fina, como folhas e cabelo.
- **Contraluz:** a borda entre o claro e o escuro pode ficar com um halo leve.
- **ImageMagick 7:** a receita foi testada no ImageMagick 6. Ela usa só operadores que existem nos dois e corta os
  valores depois de cada conta de cor, como o 7 do Termux precisa. Mesmo assim, não foi rodada num celular.
- **Tempo:** cada foto leva alguns segundos a mais, porque ele lê a foto para medir antes e depois.
