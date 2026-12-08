# Casos de uso

## Atores

| Ator | Descrição |
|---|---|
| **Analista** | Pessoa da equipe de comunicação ou marketing que acompanha as marcas no painel. |
| **Administrador** | Cadastra marcas, usuários e parâmetros de alerta (pelo admin do Django). |
| **Sistema externo** | Consome a API REST (outro painel, planilha, script). |
| **Agendador** | Celery Beat (ou `agenda_local`) que dispara coletas, análises e a detecção. |
| **Bluesky / YouTube** | Fontes de dados externas. |

## Diagrama

```mermaid
flowchart LR
    A([Analista]) --- UC1[UC01 Acompanhar visão geral]
    A --- UC2[UC02 Filtrar por marca, fonte e período]
    A --- UC3[UC03 Investigar uma crise]
    A --- UC4[UC04 Reproduzir a crise]
    A --- UC5[UC05 Explorar tópicos]
    A --- UC6[UC06 Comparar marcas]
    A --- UC7[UC07 Emitir relatório]
    A --- UC8[UC08 Receber alerta de crise]
    ADM([Administrador]) --- UC9[UC09 Cadastrar marca]
    ADM --- UC13[UC13 Preparar demonstração]
    EXT([Sistema externo]) --- UC10[UC10 Consultar a API]
    AG([Agendador]) --- UC11[UC11 Coletar menções]
    AG --- UC12[UC12 Detectar crises]
    UC11 --- BS([Bluesky])
    UC11 --- YT([YouTube])
    UC12 -. inclui .-> UC8
```

## Descrições

### UC01 — Acompanhar visão geral
- **Ator:** Analista.
- **Fluxo principal:**
  1. O analista abre o painel.
  2. O sistema mostra os indicadores (menções, % negativo, índice de crise atual, engajamento, tópico em alta), a série de menções por sentimento, o índice de crise, o feed ao vivo e os tópicos em alta da marca escolhida.
  3. Novas menções e crises aparecem sem recarregar a página.
- **Alternativo:** sem marcas cadastradas, o sistema mostra um aviso com link para o cadastro.

### UC02 — Filtrar por marca, fonte e período
- **Ator:** Analista.
- **Fluxo principal:**
  1. O analista escolhe a marca, a fonte (Combinado, Bluesky, YouTube ou Lado a lado) e o período.
  2. Todas as áreas da tela são recalculadas.
  3. O filtro fica na URL e pode ser compartilhado.
- **Alternativos:**
  - Arrastar o gráfico seleciona um intervalo. A tabela e os indicadores passam a usar esse intervalo. `Esc` limpa a seleção.
  - No celular, os filtros ficam num painel que abre pelo botão de resumo.

### UC03 — Investigar uma crise
- **Ator:** Analista.
- **Pré-condição:** existe ao menos uma crise registrada.
- **Fluxo principal:**
  1. Na tela **Crises**, o analista escolhe uma crise.
  2. O sistema mostra o índice ao longo do tempo, os picos secundários e a origem da crise com a participação de cada rede.
  3. O sistema também mostra os posts do epicentro, os tópicos envolvidos e o relatório.

### UC04 — Reproduzir a crise
- **Ator:** Analista.
- **Fluxo principal:**
  1. Na tela da crise, o analista inicia o replay.
  2. O sistema reproduz a crise minuto a minuto: as menções chegam na ordem em que foram publicadas, e o índice e a participação das redes se atualizam.
  3. O analista pode pausar, mudar a velocidade e arrastar a linha do tempo.

### UC05 — Explorar tópicos
- **Ator:** Analista.
- **Fluxo:** o sistema lista os tópicos com volume, crescimento e sentimento, o fluxo de tópicos no tempo e as hashtags em alta. Clicar num tópico filtra a tela pelo termo.

### UC06 — Comparar marcas
- **Ator:** Analista.
- **Fluxo:** o analista escolhe duas ou mais marcas. O sistema mostra gráficos múltiplos de volume e sentimento, a dispersão volume × % negativo e as crises de cada marca.

### UC07 — Emitir relatório
- **Ator:** Analista.
- **Fluxo principal:**
  1. Em **Relatórios**, o analista escolhe marca, fonte e período.
  2. O sistema monta o relatório com resumo, conclusões em texto, gráficos, comparação entre redes, crises e tópicos.
  3. O analista imprime ou salva em PDF (A4) ou exporta CSV.

### UC08 — Receber alerta de crise
- **Atores:** Analista (recebe); Agendador (dispara, via UC12).
- **Fluxo principal:**
  1. Uma crise nova ou um pico secundário gera um aviso na interface, além de e-mail para os destinatários da marca.
  2. Clicar no aviso abre a crise.
- **Regra:** crises gêmeas (Combinado e rede) geram um único alerta.

### UC09 — Cadastrar marca
- **Ator:** Administrador.
- **Fluxo:**
  1. No admin (`/admin/`), o administrador cadastra nome, código, termos, hashtags, perfis e canais, idiomas e os parâmetros de alerta.
  2. A marca passa a ser coletada no próximo ciclo.

### UC10 — Consultar a API
- **Ator:** Sistema externo.
- **Fluxo principal:**
  1. O sistema externo obtém um token em `/api/token/`.
  2. Ele consulta os endpoints documentados em `/api/docs/`, com os filtros `estacao`, `fonte`, `de` e `ate`.
- **Alternativo:** parâmetro inválido. A API devolve 400 com a mensagem em português.

### UC11 — Coletar menções
- **Ator:** Agendador; Bluesky e YouTube.
- **Fluxo principal:**
  1. O Jetstream entrega os posts do Bluesky em tempo real.
  2. As tarefas periódicas buscam posts e comentários e atualizam as métricas.
  3. Cada menção é casada com as marcas, gravada (autor em hash), analisada e somada às janelas de 15 min.
- **Alternativo:** cota do YouTube no limite. A coleta do YouTube para até a cota zerar, e o painel mostra o estado.

### UC12 — Detectar crises
- **Ator:** Agendador.
- **Fluxo principal:**
  1. A cada 5 min, o detector compara a última janela com a base de 7 dias, no Combinado e em cada rede.
  2. Se passar do limite, ele abre ou atualiza a crise, registra o epicentro e os tópicos e dispara o UC08.
  3. Ao encerrar a crise, ele gera o relatório.

### UC13 — Preparar demonstração
- **Ator:** Administrador.
- **Fluxo:**
  1. O administrador roda `popular_demo` para criar marcas fictícias com histórico.
  2. Durante a apresentação, roda `simular --estacao <marca> --abalo-em 90s --fonte youtube`.
  3. A crise aparece ao vivo no painel.
  4. `simular --limpar` remove os dados da simulação.
