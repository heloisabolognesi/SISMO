# Deploy 24/7 gratuito

O SISMO fica online sem depender de um PC ligado:

| Parte | Onde | Custo |
|---|---|---|
| Painel, API, WebSocket, coleta do Bluesky e agenda de tarefas | **Render** (Web Service, plano Free, 512 MB) | grátis, sem cartão |
| Banco PostgreSQL | **Supabase** (projeto em São Paulo, Transaction pooler, porta 6543) | grátis |

## Por que o Render

- O SISMO é um único app Django: as telas são templates do próprio Django, não um front separado. Por isso não há o que publicar na Vercel, que também não mantém processos rodando nem WebSocket.
- Opções avaliadas e descartadas:
  - **Railway:** não tem mais plano grátis.
  - **Hugging Face:** passou a cobrar por Spaces Docker.
  - **Oracle Cloud Always Free:** exige cartão de crédito aceito na verificação.
- O Render grátis não pede cartão; o login é com a conta do GitHub.

## Limitações do plano grátis e como foram contornadas

- **512 MB de RAM.** Cada processo com o modelo BERTweet (`pysentimiento`) usa cerca de 1 GB.
  - Na nuvem, o sentimento usa o classificador léxico (`SENTIMENT_BACKEND=textblob`: TextBlob mais o léxico PT do projeto), definido no [Dockerfile.render](../Dockerfile.render).
  - Painel, coleta e agenda rodam num só processo ([rodar_nuvem](../core/management/commands/rodar_nuvem.py)), que usa cerca de 300 MB.
  - No PC, o `INICIAR.bat` continua usando o BERTweet.
- **Dorme após 15 min sem visitas.** O próprio app visita o seu endereço público (`/healthz`) a cada 4 min, então fica acordado 24/7.
  - O limite de 750 h por mês do plano grátis cobre um serviço ligado o mês todo.
- **Distância até o banco.** O Render não tem servidor no Brasil, então ele roda em Virginia (EUA) e o banco fica em São Paulo. As telas ficam um pouco mais lentas do que no PC.

## Como funciona

- **Configuração:** [render.yaml](../render.yaml), o Blueprint do Render, descreve o serviço. Ele usa o [Dockerfile.render](../Dockerfile.render) e o script [scripts/iniciar_nuvem.sh](../scripts/iniciar_nuvem.sh), que roda o `migrate` e depois o `rodar_nuvem`.
- **Deploy automático:** o Render reconstrói e publica sozinho a cada push na `main`.
- **Domínio e HTTPS:** o `settings.py` aceita sozinho o domínio do Render (`RENDER_EXTERNAL_HOSTNAME`) e o HTTPS do proxy. O link fica `https://sismo.onrender.com` ou parecido.

## Configuração (uma vez)

1. Abra https://render.com/deploy?repo=https://github.com/Noahzzxr/sismo e entre com **GitHub**.
2. Em *Blueprint Name*, coloque `sismo`. Depois preencha as variáveis pedidas, com os valores do `.env`:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | URL do Supabase (Transaction pooler, porta 6543) |
| `AUTHOR_HASH_SALT` | o **mesmo** do `.env` local |
| `BLUESKY_HANDLE` | conta do Bluesky |
| `BLUESKY_APP_PASSWORD` | app password do Bluesky |
| `YOUTUBE_API_KEY` | chave da YouTube Data API v3 |

O `SECRET_KEY` é gerado pelo Render.

3. Clique em **Deploy Blueprint**. O primeiro build leva de 5 a 10 minutos.

## Cuidados

- **Não rode a coleta no PC ao mesmo tempo que a nuvem, usando o mesmo banco.** Os posts repetidos são descartados, mas o YouTube gastaria a cota duas vezes.
- **Trocar uma senha:** no Render, abra *sismo → Environment*, altere o valor e salve. O serviço reinicia sozinho.
- **Logs:** no Render, em *sismo → Logs*.
