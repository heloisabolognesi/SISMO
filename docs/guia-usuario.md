# Guia do usuário

O SISMO acompanha o que as pessoas dizem sobre as marcas cadastradas no **Bluesky** e no **YouTube** e avisa quando uma conversa negativa foge do normal, ou seja, uma **crise**.

## Vocabulário

| Termo | Significado |
|---|---|
| **Marca** | Empresa ou produto monitorado. Cada uma tem um código de 2 dígitos (ex.: 06). |
| **Menção** | Post, resposta ou comentário que cita a marca. |
| **Sentimento** | Positivo, neutro ou negativo, calculado por um modelo de linguagem treinado em português. |
| **Índice de crise** | De 0 a 10. Mede quanto o volume ou a proporção de menções negativas fugiu do normal para aquele dia da semana e horário. Acima do **limite de alerta** (linha tracejada), abre-se uma crise. |
| **Crise** | Período em que o índice passou do limite. Tem um código, ex.: `AB-06-261128-0021` (marca 06, 28/11/2026, crise nº 21). |
| **Origem da crise** | Rede onde a crise começou ou que teve a maior participação. |
| **Picos secundários** | Novas subidas durante a mesma crise. |
| **Relatório** | Texto gerado ao fim da crise e documento imprimível do período. |

## A tela

- **Barra lateral:** as seções (Visão geral, Marcas, Tópicos, Crises, Comparativo, Relatórios) e, embaixo, o estado de cada fonte:
  - **BSKY**: coleta do Bluesky em tempo real.
  - **YT**: coleta do YouTube e cota da API.
  - **WS**: conexão ao vivo com o painel.

  Ponto laranja piscando = ao vivo. Use o botão de lua ou sol para trocar o tema.
- **Barra de filtros:** marca, fonte e período. Vale para a tela inteira e fica no endereço da página, então dá para mandar o link para alguém e a pessoa vê a mesma coisa.
  - **Combinado:** as duas redes somadas.
  - **Bluesky** ou **YouTube:** só uma rede.
  - **Lado a lado:** as duas redes em gráficos paralelos, com a mesma escala.
  - **Período:** 24 h, 7 dias, 30 dias ou **Personalizado** (escolha início e fim).
- **No celular**, os filtros ficam recolhidos num botão que mostra o resumo (ex.: “Lumen Telecom · Combinado · 7 dias”). Toque nele para abrir.

## Visão geral

1. **Indicadores:** menções, % negativo, índice de crise atual, engajamento e tópico em alta, com a variação em relação ao período anterior.
2. **Menções ao longo do tempo:** áreas empilhadas por sentimento. O texto acima do gráfico resume o período em uma frase.
3. **Índice de crise:** a linha do índice com o limite de alerta. As faixas sombreadas são as crises.
4. **Feed:** as menções mais recentes chegando ao vivo. Clique numa linha para abrir o post original.
5. **Tópicos em alta:** clique num tópico para filtrar a tela por ele.

**Filtrar arrastando:** arraste sobre qualquer gráfico para selecionar um intervalo. Indicadores, feed e os outros gráficos passam a mostrar só aquele trecho. Um chip “Período selecionado” aparece na barra de filtros. Clique no × ou tecle `Esc` para limpar.

## Crises

- A lista mostra início, duração, marca, índice máximo, origem e status (ativa, monitorando, encerrada). Use as abas para filtrar pelo status.
- O gráfico no topo mostra o índice e as crises do período. Arraste nele para filtrar a lista.
- **Detalhe da crise:**
  - índice ao longo do tempo e picos secundários;
  - participação de cada rede (“origem: YouTube, 93%”);
  - posts do epicentro, os mais engajados e negativos;
  - tópicos envolvidos e o relatório.
- **Replay:** reproduz a crise como aconteceu. As menções entram na ordem e o índice sobe. Use `Espaço` para tocar ou pausar e escolha a velocidade.

## Tópicos

Os tópicos são grupos de palavras que aparecem juntas nas menções (ex.: “entrega · atraso · pedido”). Para cada tópico, a tela mostra volume, crescimento em relação à janela anterior e sentimento médio. O **fluxo** mostra como os tópicos sobem e descem no tempo, e há também a lista de hashtags em alta.

## Comparativo

Escolha duas ou mais marcas. A tela mostra:
- **Gráficos múltiplos:** um por marca, na mesma escala.
- **Dispersão volume × % negativo:** marcas no canto superior direito estão falando muito e mal.
- **Crises de cada marca.**

## Relatórios

1. Escolha marca, fonte e período na barra de filtros.
2. O relatório traz resumo, conclusões em texto, gráficos, comparação entre redes, crises e tópicos.
3. **Imprimir / salvar PDF:** sai em A4, sem os menus.
4. **Exportar CSV:** baixa os dados do período para planilha.

## Alertas

Quando uma crise começa ou tem um novo pico, aparece um aviso no canto da tela (em qualquer página) e um e-mail é enviado aos destinatários da marca. Se a crise aparece no Combinado e numa rede ao mesmo tempo, você recebe **um** aviso só.

## Barra de comando e atalhos

Tecle `Ctrl K` (ou clique na lupa) e escreva o que quer, por exemplo:

- `ifood negativo youtube últimos 7 dias`
- `crises ativas`
- `comparar ifood nubank`
- `relatório ifood 30 dias`

| Tecla | Ação |
|---|---|
| `Ctrl K` | Barra de comando |
| `1` `2` `3` `4` | Fonte: Combinado, Bluesky, YouTube, Lado a lado |
| `J` / `K` | Próxima / anterior linha do feed |
| `Enter` | Abrir o post selecionado |
| `Esc` | Limpar o período selecionado |
| `F` | Modo apresentação (tela cheia) |
| `Espaço` | Replay da crise: tocar / pausar |
| `?` | Lista de atalhos |

## Acessibilidade

- Tudo funciona pelo teclado. O primeiro `Tab` mostra o link **Pular para o conteúdo**.
- As redes se distinguem também pela forma, não só pela cor:
  - **Bluesky:** linha contínua e marcador ●;
  - **YouTube:** linha tracejada e marcador ■.
- Os gráficos têm descrição em texto e uma frase-resumo acima.
- Com “reduzir movimento” ligado no sistema, as animações são desligadas.
