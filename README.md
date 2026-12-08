# SISMO — monitoramento de reputação de marcas

[![Python](https://img.shields.io/badge/Python-3.12%20%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Django](https://img.shields.io/badge/Django-5.2-092E20?logo=django&logoColor=white)](https://www.djangoproject.com/)
[![Docker](https://img.shields.io/badge/Docker-supported-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

O SISMO monitora menções a marcas no **Bluesky** e no **YouTube** para ajudar equipes a acompanhar a percepção do público e identificar crises de reputação.

O sistema coleta as menções, classifica o sentimento, identifica assuntos em alta, calcula métricas de acompanhamento e envia alertas quando detecta alterações fora do padrão.

> Projeto acadêmico de TCC do curso de Desenvolvimento de Sistemas — SENAI.

**Status:** projeto acadêmico com modo de demonstração e opções de execução local, Docker e Render.

## Acesso rápido

- [Documentação técnica e funcional](https://app.notion.com/p/Documenta-o-T-cnica-e-Funcional-SISMO-42b72223d84f8183afaff2c08cc313ca?source=copy_link)
- [Guia de instalação](docs/instalacao.md)
- [Guia de deploy](docs/deploy.md)
- [Documentação da API](#documentação-da-api)
- [Modo de demonstração](#modo-de-demonstração)

![Visão geral do SISMO](docs/img/visao-geral.png)

## O que o SISMO faz

### Coleta de dados

- Captura publicações do Bluesky em tempo real por meio do Jetstream.
- Executa buscas periódicas no Bluesky.
- Coleta comentários do YouTube.
- Controla a cota diária da YouTube Data API v3.

### Análise de conteúdo

- Classifica o sentimento em português com `pysentimiento`.
- Disponibiliza TextBlob como alternativa para ambientes com menos recursos.
- Calcula métricas em janelas de 15 minutos.
- Identifica tópicos com TF-IDF e NMF.
- Permite analisar os dados de forma combinada ou separada por fonte.

### Detecção de crises

- Calcula um índice de crise de 0 a 10.
- Compara os dados com a linha de base do mesmo horário nos últimos 7 dias.
- Detecta crises no conjunto de dados e individualmente por rede social.
- Identifica a origem da crise e eventuais picos secundários.
- Gera relatórios automaticamente.
- Envia alertas por e-mail e pela interface sem duplicidade.

### Painel de acompanhamento

- Visões de Visão geral, Marcas, Tópicos, Crises, Comparativo e Relatórios.
- Replay de crises para análise do histórico.
- Exportação de relatórios para CSV e impressão em formato A4.
- Filtros por marca, fonte e período.
- Seleção de intervalos diretamente no gráfico.
- Barra de comandos acessível pelo atalho `Ctrl + K`.
- Tema claro e escuro.
- Interface adaptada para dispositivos móveis.

## Arquitetura

```mermaid
flowchart LR
    A[Bluesky / Jetstream] --> B[Coleta]
    C[YouTube Data API] --> B
    B --> D[Pipeline de processamento]
    D --> E[Sentimento e tópicos]
    D --> F[Métricas e linha de base]
    F --> G[Detecção de crises]
    E --> H[(PostgreSQL ou SQLite)]
    F --> H
    G --> H
    H --> I[Dashboard Django]
    H --> J[API REST]
    G --> K[Alertas por e-mail]
    I --> L[WebSocket em tempo real]
