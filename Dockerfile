# --- Estágio 1: compila o CSS do Tailwind ----------------------------------
FROM node:22-alpine AS css
WORKDIR /build
COPY package.json tailwind.config.js ./
RUN npm install --no-audit --no-fund
COPY static ./static
COPY templates ./templates
RUN npm run build:css

# --- Estágio 2: aplicação Python -------------------------------------------
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONUTF8=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/opt/modelos/huggingface \
    NLTK_DATA=/opt/modelos/nltk_data \
    PORT=7860
WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential libpq-dev \
 && rm -rf /var/lib/apt/lists/*

# Modelos baixados no build (fora de /app): o contêiner sobe sem depender do Hugging Face Hub.
COPY requirements.txt .
RUN pip install torch --index-url https://download.pytorch.org/whl/cpu \
 && pip install -r requirements.txt \
 && python -c "import nltk; [nltk.download(p, quiet=True) for p in ('stopwords','punkt','punkt_tab')]" \
 && python -c "from pysentimiento import create_analyzer; create_analyzer(task='sentiment', lang='pt')"

COPY . .
COPY --from=css /build/static/legacy/css/sismo.css ./static/legacy/css/sismo.css
RUN python manage.py collectstatic --noinput

# Hugging Face Spaces roda o contêiner como o usuário 1000: ele precisa ler e escrever aqui.
RUN useradd -m -u 1000 sismo \
 && chown -R sismo /app /opt/modelos \
 && chmod +x scripts/iniciar_nuvem.sh
USER sismo
ENV HOME=/home/sismo HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1

EXPOSE 7860
CMD ["sh", "scripts/iniciar_nuvem.sh"]
