# Justificativa técnica

Este documento explica as principais escolhas de tecnologia e de método do SISMO e as alternativas consideradas.

## Back-end

| Escolha | Por quê | Alternativas consideradas |
|---|---|---|
| **Django 5.2** | ORM maduro, migrações, admin pronto para o cadastro de marcas, autenticação e proteção CSRF de fábrica. O admin elimina uma tela inteira de CRUD. | Flask/FastAPI: mais leves, mas exigiriam montar admin, ORM e autenticação à parte. |
| **Django REST Framework + drf-spectacular** | Serialização, paginação, limite de requisições e autenticação por token. O drf-spectacular gera o OpenAPI e o Swagger a partir do código, então a documentação não fica desatualizada. | FastAPI: gera OpenAPI nativamente, mas duplicaria os modelos fora do Django. |
| **Channels + Daphne** | WebSocket no mesmo projeto Django para o feed e os alertas ao vivo. Sem Redis, os consumidores fazem polling no banco, e o projeto roda localmente sem infraestrutura extra. | SSE: só servidor → cliente e menos suporte no Django. Polling puro no front: mais requisições e mais atraso. |
| **Celery + Beat** | Coletas, análise e detecção são periódicas e não podem travar as requisições web. Sem Redis, `agenda_local` roda as mesmas tarefas em sequência. | Cron do sistema: não tem fila nem novas tentativas e não é portável para Windows. |
| **PostgreSQL (produção) / SQLite (local)** | PostgreSQL aguenta escrita concorrente de coletores e workers. SQLite permite clonar e rodar sem instalar nada. O código não depende de recursos específicos de nenhum dos dois. | MongoDB: os dados são relacionais (marca → post → sentimento → crise). |

## Coleta

- **Bluesky via Jetstream:** fluxo público em JSON de todos os posts da rede, sem limite de taxa e mais simples que o *firehose* binário (CAR/CBOR). A busca periódica cobre o que chegou enquanto o coletor estava parado.
- **YouTube Data API v3:** única forma oficial de ler comentários. A cota de 10.000 unidades por dia é o recurso mais escasso. Por isso:
  - a descoberta de vídeos (100 unidades por busca) roda a cada 6 h;
  - os comentários (1 unidade por página) rodam a cada 20 min;
  - todo uso é registrado em `QuotaUsage`, e a coleta para em 90% da cota.
- **LGPD:** o autor é guardado só como SHA-256 com salt. Dá para contar autores distintos sem saber quem são.

## Análise de sentimento

- **pysentimiento (`bertweet-pt-sentiment`):** modelo treinado em tweets em português, com gírias, ironia leve e abreviações típicas de rede social. Roda em CPU a cerca de 5 posts por segundo, suficiente para o volume monitorado.
- **TextBlob como reserva:** usado nos testes e em máquinas sem o modelo. É mais fraco em português, por isso não é o padrão.
- **Pré-processamento (NLTK):** remove URLs e menções, normaliza risadas e repetições e tira *stopwords* para os tópicos (não para o sentimento, porque “não” muda o sentido).
- Alternativas descartadas:
  - **APIs pagas** (Google NL, AWS Comprehend): custo por chamada e dados enviados a terceiros.
  - **LLM genérico:** lento e caro para classificar cada menção.

## Tópicos

- **TF-IDF + NMF (scikit-learn):** os resultados são interpretáveis, já que cada tópico é uma lista de termos com peso. É rápido em CPU e determinístico com semente fixa.
- A janela é adaptativa (24 h, 72 h ou 168 h): marcas com pouco volume usam janelas maiores para ter texto suficiente.
- O crescimento é medido contra o tópico equivalente da janela anterior, casado pelos termos.
- Alternativas descartadas:
  - **LDA:** pior em textos curtos.
  - **BERTopic:** melhor qualidade, mas exige embeddings e muito mais memória e tempo.

## Detecção de crises

- **Linha de base sazonal:** a última janela de 15 min é comparada com a média e o desvio do mesmo horário nos 7 dias anteriores. Um pico às 20 h de domingo é normal; às 4 h de terça, não.
- **z-score com piso de Poisson:** com pouco volume, o desvio observado é quase zero e qualquer menção viraria crise. O desvio mínimo é então `√média`, o esperado para contagens aleatórias.
- **Taxa de negativos (binomial):** uma crise pode ter volume normal e sentimento muito pior. O desvio esperado da proporção é `√(p(1−p)/n)`.
- **Índice de crise:** `M = min(10, 2,6 · ln(1 + z))`. A escala logarítmica de 0 a 10 é fácil de comunicar, e z = 2,5 dá cerca de 3,3, o limite padrão.
- **Máquina de estados:**
  - **ativo:** a crise foi aberta;
  - **monitorando:** o índice caiu;
  - **pico secundário:** uma nova subida durante a crise;
  - **encerrado:** a crise terminou.

  O intervalo de espera entre crises evita que uma mesma crise gere vários alertas.
- **Por rede e combinado:** uma crise pode começar só no YouTube (um vídeo viral) e ser diluída no total. Por isso o detector roda nos três recortes e registra a participação de cada rede. Gêmeas geram um único alerta.
- Alternativas descartadas:
  - **Limite fixo de menções:** não se adapta ao tamanho de cada marca.
  - **Prophet / ARIMA:** mais pesados e menos explicáveis numa banca.
  - **Isolation Forest:** não diz *por que* disparou.

## Front-end

- **Sem framework SPA:** páginas renderizadas pelo Django com módulos ES nativos e um *store* pequeno (`estado.js`) sincronizado com a URL. Não há etapa de build nem `node_modules` em produção, e cada tela continua funcionando como página própria (link, voltar, imprimir).
- **D3 (vendorizado):** controle fino de eixos, *brush* sincronizado entre gráficos, faixas de crise e rótulos diretos. Bibliotecas prontas (Chart.js) não fazem seleção sincronizada nem rótulos sem legenda.
- **Design:**
  - IBM Plex Sans/Mono, com números tabulares para comparar valores;
  - um único acento (#F25C05), só para foco, seleção e “ao vivo”;
  - cores de sentimento só em dados de sentimento;
  - redes diferenciadas por forma além da cor (acessibilidade a daltônicos).
- **Acessibilidade:** auditoria automatizada com axe-core em todas as telas, nos dois temas, com zero violações WCAG 2.1 A/AA. Navegação por teclado, foco visível, marcos de página e alvos de toque de 44 px no celular.

## Modo demonstração

- **`popular_demo`:** gera 30 dias de histórico de marcas fictícias. O sentimento já vem rotulado (classificar 10 mil posts levaria cerca de 1 h em CPU). Métricas, tópicos e crises são calculados pelo código real, então a demonstração exercita o detector de verdade.
- **`simular`:** injeta menções pelo pipeline real (registro, sentimento, métricas, WebSocket, detector). É a reserva para a apresentação caso uma API externa caia.

## Testes

pytest + pytest-django, com 78 testes. Eles cobrem:
- casamento de termos e coleta (com as APIs simuladas);
- sentimento e métricas;
- tópicos;
- máquina de estados das crises;
- notificações sem duplicidade;
- API (parâmetros, erros em português, compatibilidade sem `fonte`);
- WebSocket;
- modo demonstração, com um teste ponta a ponta: crise só no YouTube aparece no filtro YouTube e no Combinado com origem YouTube, mas não no Bluesky;
- estrutura acessível das telas.
