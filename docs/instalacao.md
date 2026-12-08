# Instalação

Há dois modos de rodar o projeto:

- **Local:** SQLite, sem Redis e sem Docker. É o mais simples e serve para desenvolvimento e apresentação.
- **Docker:** PostgreSQL, Redis, Celery e Daphne, para servidor.

## Pré-requisitos

- Python 3.12
- Git
- (opcional) Node.js 20+, só para recompilar o CSS do front legado
- (opcional) Docker e Docker Compose

## 1. Modo local (Windows, Linux ou macOS)

```bash
git clone https://github.com/Noahzzxr/sismo.git
cd sismo
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate

# PyTorch só de CPU (bem menor que a versão padrão):
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
```

### Configurar o `.env`

```bash
cp .env.example .env      # Windows: copy .env.example .env
```

Preencha pelo menos:

| Variável | Para quê |
|---|---|
| `SECRET_KEY` | Chave do Django. Para gerar uma: `python -c "import secrets; print(secrets.token_urlsafe(50))"` |
| `AUTHOR_HASH_SALT` | Salt do hash dos autores (LGPD). Não mude depois de coletar dados. |
| `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` | Conta do Bluesky e *app password* (Settings → Privacy and security → App passwords). |
| `YOUTUBE_API_KEY` | Chave da YouTube Data API v3 (Google Cloud Console → Credenciais). |

Deixe `DATABASE_URL` e `REDIS_URL` vazios para usar SQLite e rodar sem Redis.

### Criar o banco e o usuário

```bash
python manage.py migrate
python manage.py createsuperuser
```

### Rodar

Em terminais separados:

```bash
python manage.py runserver          # painel em http://127.0.0.1:8000
python manage.py run_jetstream      # Bluesky em tempo real
python manage.py agenda_local       # coletas, análise e detecção periódicas (substitui o Celery Beat)
```

Na primeira análise, o pysentimiento baixa o modelo de sentimento, com cerca de 500 MB. Em máquinas sem GPU ele classifica cerca de 5 posts por segundo. Para testar sem o modelo, use `SENTIMENT_BACKEND=textblob`.

### Cadastrar marcas

No admin (`/admin/` → Estações), cadastre nome, código de 2 dígitos, termos, hashtags, perfis do Bluesky e canais do YouTube.

### Dados de demonstração (opcional)

```bash
python manage.py popular_demo                                         # 4 marcas fictícias, 30 dias, ~30 s
python manage.py simular --estacao lumen --abalo-em 90s --fonte youtube   # crise ao vivo
python manage.py simular --limpar                                     # remove a simulação
python manage.py popular_demo --limpar                                # remove a demonstração
```

## 2. Modo Docker

```bash
cp .env.example .env      # preencha como acima
docker compose up --build
docker compose exec web python manage.py createsuperuser
```

Serviços:

| Serviço | O que roda |
|---|---|
| `web` | Daphne: HTTP e WebSocket na porta 8000 |
| `worker` | Celery |
| `beat` | Celery Beat |
| `jetstream` | Coleta em tempo real do Bluesky |
| `postgres` | PostgreSQL 16 |
| `redis` | Redis 7 |

O `docker-compose.yml` já define `DATABASE_URL` e `REDIS_URL` para os containers.

## 3. Testes

```bash
# Windows (PowerShell): $env:SENTIMENT_BACKEND="textblob"; python -m pytest -q
SENTIMENT_BACKEND=textblob python -m pytest -q
```

A suíte cobre coleta, análise, detecção, API, tempo real, demonstração e front. Ela usa um banco de teste próprio e não acessa as APIs externas.

## 4. Endereços úteis

| URL | O quê |
|---|---|
| `/` | Visão geral |
| `/estacoes/`, `/topicos/`, `/abalos/`, `/comparativo/`, `/laudo/` | Marcas, Tópicos, Crises, Comparativo, Relatórios |
| `/admin/` | Administração |
| `/api/docs/` | Documentação interativa da API (Swagger) |
| `/api/redoc/` | Documentação da API (ReDoc) |
| `/_componentes/` | Catálogo de componentes (só com `DEBUG=True`) |

## Problemas comuns

| Sintoma | Causa e solução |
|---|---|
| `BSKY parado` na barra lateral | O `run_jetstream` não está rodando. |
| `YT cota` | A cota diária do YouTube acabou. Ela volta à meia-noite do horário do Pacífico. |
| Primeira análise demora ~1 min | O modelo de sentimento está sendo carregado. Só acontece na primeira vez. |
| `429 Too Many Requests` na API | Limite de requisições atingido. O front repete sozinho. Scripts devem respeitar `Retry-After`. |
