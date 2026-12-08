# SISMO — monitoramento de reputação de marcas

O SISMO monitora menções a marcas no **Bluesky** e no **YouTube** para ajudar equipes a acompanhar a percepção do público e identificar crises de reputação.

O sistema coleta as menções, classifica o sentimento, identifica assuntos em alta, calcula métricas de acompanhamento e envia alertas quando detecta alterações fora do padrão.

> Projeto de TCC do curso de Desenvolvimento de Sistemas — SENAI.

## Documentação técnica e funcional

A documentação técnica e funcional completa do SISMO está disponível no Notion:

[**Acessar documentação técnica e funcional do SISMO**](https://app.notion.com/p/Documenta-o-T-cnica-e-Funcional-SISMO-42b72223d84f8183afaff2c08cc313ca?source=copy_link)

![Visão geral do SISMO](docs/img/visao-geral.png)

## Funcionalidades

### Coleta de dados

- Captura de publicações do Bluesky em tempo real por meio do Jetstream.
- Busca periódica de conteúdos do Bluesky.
- Coleta de comentários do YouTube.
- Controle da cota diária da API do YouTube.

### Análise de conteúdo

- Classificação de sentimento em português com o `pysentimiento`.
- Métricas calculadas em janelas de 15 minutos.
- Identificação de tópicos com TF-IDF e NMF.
- Acompanhamento separado ou combinado por fonte.

### Detecção de crises

- Índice de crise de 0 a 10.
- Comparação com a linha de base do mesmo horário nos últimos 7 dias.
- Detecção de crises no conjunto de dados e por rede social.
- Identificação da origem da crise e de picos secundários.
- Geração automática de relatórios.
- Alertas por e-mail e na interface, sem notificações duplicadas.

### Painel de acompanhamento

- Visões de Overview, Marcas, Tópicos, Crises, Comparativo e Relatórios.
- Replay de crises para análise do histórico.
- Exportação de relatórios para CSV e impressão em formato A4.
- Filtros por marca, fonte e período.
- Seleção de intervalos diretamente no gráfico.
- Barra de comandos acessível pelo atalho `Ctrl + K`.
- Temas claro e escuro.
- Interface adaptada para dispositivos móveis.

### API e demonstração

- API REST documentada automaticamente com Swagger em `/api/docs/`.
- Parâmetro `fonte` disponível nos endpoints de análise.
- Modo demonstração com simulação de uma crise ao vivo.
- Opção de carregar marcas fictícias com 30 dias de histórico.

## Demonstração para Windows

O repositório disponibiliza um pacote completo na página de [Releases](https://github.com/Noahzzxr/sismo/releases).

O arquivo `sismo-windows.zip` já inclui:

- Código-fonte do projeto.
- Ambiente Python.
- Modelos de linguagem.
- Banco de dados com dados coletados.
- Arquivo `.env` para demonstração.

Para executar:

1. Baixe o arquivo `.zip` na página de Releases.
2. Extraia o conteúdo em uma pasta.
3. Execute o arquivo `INICIAR.bat`.

Para gerar um novo pacote a partir do ambiente local:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\empacotar_windows.ps1
