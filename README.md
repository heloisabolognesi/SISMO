# SISMO — monitoramento de reputação de marcas

O SISMO acompanha o que se diz sobre marcas no **Bluesky** e no **YouTube**:

- classifica o sentimento de cada menção;
- descobre os assuntos em alta;
- detecta **crises de reputação**, ou seja, picos anormais de volume ou de menções negativas;
- avisa a equipe em tempo real, informando em qual rede a crise começou.

Projeto de TCC — SENAI.

![Visão geral](docs/img/visao-geral.png)

## O que faz

- **Coleta:**
  - Bluesky em tempo real (Jetstream) e por busca periódica;
  - comentários do YouTube, com controle da cota diária da API.
- **Análise:**
  - sentimento com modelo treinado em português (pysentimiento);
  - métricas em janelas de 15 min;
  - tópicos com TF-IDF + NMF.
- **Crises:**
  - índice de 0 a 10 contra a linha de base do mesmo horário nos últimos 7 dias;
  - detecção no total e por rede, com origem da crise e picos secundários;
  - relatório automático;
  - alertas por e-mail e na tela, sem duplicidade.
- **Painel:**
  - Visão geral, Marcas, Tópicos, Crises (com replay), Comparativo e Relatórios (impressão A4 e CSV);
  - filtro por marca, fonte (Combinado · Bluesky · YouTube · Lado a lado) e período;
  - seleção arrastando o gráfico;
  - barra de comando (`Ctrl K`), tema claro e escuro, uso no celular.
- **API REST** documentada em `/api/docs/` (Swagger), com o parâmetro `fonte` em todos os endpoints.
- **Modo demonstração:** simulação de crise ao vivo em uma marca real (removível depois) e, opcionalmente, marcas fictícias com 30 dias de histórico.

## Pacote completo para Windows (sem instalar nada)

Na página [Releases](https://github.com/Noahzzxr/sismo/releases) está o `sismo-windows.zip`, com tudo: código, `.env`, banco com os dados coletados, modelos de linguagem e Python embutido.

1. Baixe e extraia o `.zip` numa pasta.
2. Dê dois cliques em `INICIAR.bat`.

Para gerar um pacote novo a partir do seu ambiente:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\empacotar_windows.ps1   # gera dist\sismo-windows.zip
```

## Rodar em 1 minuto (local, sem Docker)

```bash
python -m venv .venv
.venv\Scripts\activate            # Linux/macOS: source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
copy .env.example .env            # Linux/macOS: cp .env.example .env  — preencha as chaves
python manage.py migrate
python manage.py popular_demo     # dados de demonstração
python manage.py runserver
```

Abra http://127.0.0.1:8000.

Para coletar dados reais, rode também `python manage.py run_jetstream` e `python manage.py agenda_local`.

Crise ao vivo para apresentação (em uma marca real, sem marcas fictícias), ou pelo menu do `DEMONSTRACAO.bat`:

```bash
python manage.py simular --estacao ifood --abalo-em 60s --fonte youtube
python manage.py simular --limpar
```

Roteiro passo a passo: [docs/roteiro-apresentacao.md](docs/roteiro-apresentacao.md).

Instruções completas, incluindo Docker: [docs/instalacao.md](docs/instalacao.md).

## Testes

```bash
SENTIMENT_BACKEND=textblob python -m pytest -q
```

## Documentação

| Documento | Conteúdo |
|---|---|
| [Requisitos](docs/requisitos.md) | Requisitos funcionais, não funcionais e regras de negócio |
| [Modelo de dados](docs/der.md) | DER e observações sobre as tabelas |
| [Casos de uso](docs/casos-de-uso.md) | Atores, diagrama e fluxos |
| [Instalação](docs/instalacao.md) | Local, Docker, testes, problemas comuns |
| [Supabase](docs/supabase.md) | Usar o PostgreSQL do Supabase e migrar os dados do SQLite |
| [Guia do usuário](docs/guia-usuario.md) | Como usar cada tela, atalhos, acessibilidade |
| [Justificativa técnica](docs/justificativa-tecnica.md) | Por que cada tecnologia e método |
| [Contrato do front](docs/contrato-front.md) | Endpoints, eventos em tempo real e histórico de mudanças |

## Tecnologias

- **Back-end:** Python 3.12 ou 3.13, Django 5.2, Django REST Framework, drf-spectacular, Channels/Daphne, Celery.
- **Banco e fila:** PostgreSQL (Supabase ou Docker) ou SQLite, Redis (opcional).
- **NLP e tópicos:** pysentimiento, NLTK, scikit-learn.
- **Front:** D3, módulos ES nativos, IBM Plex.

## Estrutura

```
sismo/       configurações (settings, urls, asgi, celery)
core/        marcas, textos e modo demonstração (popular_demo)
sources/     coleta: Bluesky (Jetstream e busca), YouTube, cota
analysis/    sentimento, métricas, tópicos e tendências
alerts/      detector de crises, notificações, relatórios e simular
realtime/    WebSocket (feed, métricas e crises ao vivo)
api/         API REST
dashboard/   telas do painel
templates/   app/ (front atual) e legacy/ (front antigo, fora das rotas)
static/      css/app, js/app (telas e componentes), vendor/d3
tests/       testes automatizados (pytest)
docs/        documentação
```

## Privacidade

- Autores são guardados apenas como hash SHA-256 com salt (LGPD).
- As chaves de API ficam no `.env`. Neste repositório o `.env` foi versionado de propósito, para o projeto rodar sem configuração. Em produção, mantenha-o fora do Git e troque as chaves.
