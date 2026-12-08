# Contrato do front-end

Registro de **tudo o que o front atual consome do back-end**: rotas, endpoints, eventos do WebSocket e campos.
Levantado a partir de `static/js/` e do back-end na branch `main` (commit `4b1a2ad`, fim da etapa 7).

**Regra:** o novo front usa este mesmo contrato. Rotas, endpoints e eventos existentes não mudam nem
perdem campos; eles só podem **ganhar** campos novos. Toda adição é registrada na seção
[Histórico de alterações](#histórico-de-alterações).

Convenções gerais:
- Datas são **epoch em milissegundos** (`Date.now()` no JS).
- O autor nunca é exposto: só os **4 primeiros caracteres** do hash SHA-256 (LGPD).
- Proporções (`neg`, `pos`, `share`, `taxaNeg`) vão de 0 a 1. O `score` de sentimento vai de −1 a 1.
- `magnitude` (exibida como **Índice de crise** no novo front) vai de 0 a 10.

---

## 1. Rotas de página (Django, `dashboard/urls.py`)

| Rota | View | Contexto de template | Observação |
|---|---|---|---|
| `/` | `sala` | `secao`, `secoes`, `fonte_dados` | Visão geral (antiga Sala do Sismógrafo) |
| `/estacoes/` | `estacoes` | idem | Marcas |
| `/topicos/` | `topicos` | idem | Tópicos (antigas Placas) |
| `/abalos/` | `abalos` | idem | Crises |
| `/abalos/<codigo>/` | `abalo_detalhe` | + `abalo_id` | Detalhe da crise. `<codigo>` = `AB-01-261130-0042` |
| `/comparativo/` | `comparativo` | idem | |
| `/laudo/` | `laudo_indice` | — | Redireciona (302) para `/laudo/ifood/` |
| `/laudo/<estacao>/` | `laudo` | + `estacao` | Relatório |
| `/admin/` | admin do Django | — | Login exigido para gravar estações |

### Metadados lidos do HTML (`templates/base.html`)

| `<meta name>` | Conteúdo | Uso no front |
|---|---|---|
| `sismo-fonte` | `api` ou `simulador` (de `SISMO_FONTE_DADOS` no `.env`) | escolhe a camada de dados |
| `csrf-token` | token CSRF da sessão | cabeçalho `X-CSRFToken` em POST/PATCH |
| `sismo-usuario` | nome do usuário logado ou vazio | habilita/explica a gravação de estações |

### Parâmetros de URL lidos pelo front

| Parâmetro | Tela | Valores |
|---|---|---|
| `estacao` | `/`, `/topicos/` | slug da estação (Tópicos aceita também `todas`) |
| `estacoes` | `/comparativo/` | slugs separados por vírgula (2 a 5) |
| `dias` | `/laudo/<estacao>/` | `7`, `14` ou `30` |
| `fonte` (novo front) | todas | `bluesky`, `youtube` ou `lado` (Lado a lado); ausente = Combinado |
| `marca`, `marcas`, `periodo`, `de`, `ate`, `sel`, `termo`, `sentimento` | novo front | estado da tela (ver `static/js/app/estado.js`) |
| `fonte` | todas | `simulador` força o modo simulador (legado; continua aceito) |
| `modo` | todas | `simulador` força o modo simulador (forma documentada) |

> **Atenção para a etapa 6 do novo plano:** `fonte` passará a significar a rede (`bluesky`/`youtube`).
> Os valores não se sobrepõem, então `?fonte=simulador` continua aceito como antes; o novo front
> também aceitará `?modo=simulador`, que fica sendo a forma documentada.

### Estado no navegador

| Chave | Onde | Valores |
|---|---|---|
| `localStorage["sismo.turno"]` | tema | `papel` ou `noite` (sempre lido dentro de `try/catch`) |
| evento `window` `sismo:turno` | troca de tema | `{noite: bool}` |
| evento `window` `sismo:abalo` | abalo recebido pelo canal global | objeto **Abalo** (seção 3) |

---

## 2. API REST (`/api/`)

Autenticação por **sessão** (cookie do admin) e **token** (`Authorization: Token <chave>`).
Leitura pública; escrita exige usuário autenticado. Erros vêm como `{"detail": "..."}` em português.

| Método | Endpoint | Resposta | Usado por |
|---|---|---|---|
| GET | `/api/estacoes/` | lista de **Estação** (sem paginação) | todas as telas |
| POST | `/api/estacoes/` | **Estação** criada (201). 403 sem login; 400 com `{"campo": [...]}` | Marcas |
| GET | `/api/estacoes/<slug>/` | **Estação** | — |
| PATCH | `/api/estacoes/<slug>/` | **Estação** atualizada | Marcas (editar, pausar) |
| GET | `/api/estacoes/<slug>/historico/?fonte=bluesky\|youtube` | **Histórico** (30 dias). Com `fonte`, só aquela rede (séries, índice, tópicos, hashtags, composição e crises detectadas nela); sem `fonte`, combinado | Visão geral, Marcas, Tópicos, Crises, Comparativo, Relatório |
| GET | `/api/estacoes/<slug>/recentes/?segundos=240&limite=400` | lista de **Post**: os `limite` (máx. 1000) mais novos da janela, em ordem cronológica | feed da Visão geral (o WebSocket envia o mesmo ao conectar) |
| GET | `/api/abalos/?dias=30&estacao=<slug>&status=ativo,monitorando&fonte=bluesky\|youtube` | lista de **Abalo**. Sem `fonte`: crises combinadas (original); com `fonte`: crises detectadas naquela rede; `fonte` inválida = 400 | Crises, contador |
| GET | `/api/abalos/<codigo>/` | **Abalo detalhado**. 404 se não existir | Detalhe da crise |
| GET | `/api/status/` | **Status** | barra de status das fontes (a cada 60 s) |
| GET | `/api/posts/?estacao=&fonte=&sentimento=&tipo=&de=&ate=&busca=` | posts paginados (`count`, `next`, `previous`, `results`; 50 por página) | API pública (etapa 8) |
| GET | `/api/posts/<id>/` | um post | API pública |
| GET | `/api/metricas/?estacao=<slug>&fonte=&horas=24&passo=15\|60\|1440` | `{estacao, fonte, passo_min, janelas: [{inicio, volume, pos, neu, neg, engajamento, score_medio, taxa_neg}]}` | API pública |
| GET | `/api/topicos/?estacao=<slug>&fonte=` | tópicos da última execução: `[{id, estacao, fonte, rotulo, termos, volume, sentimento_medio, crescimento, inicio_janela, fim_janela}]` | API pública |
| GET | `/api/tendencias/?estacao=<slug>&fonte=&limite=20` | `{estacao, fonte, janela_atual, base, termos: [...], hashtags: [...]}` | API pública |
| GET | `/api/comparativo/?estacoes=a,b,c&fonte=&dias=30` | `{fonte, dias, estacoes: [{estacao, nome, mencoes, participacao, taxa_neg, score, abalos, maior_magnitude}]}` | API pública |
| POST | `/api/token/` (`username`, `password`) | `{token}` para `Authorization: Token <chave>` | integrações |
| GET | `/api/docs/`, `/api/redoc/`, `/api/schema/` | Swagger, Redoc e OpenAPI 3 (em português) | documentação |

---

## 3. Formatos

### Estação
```json
{ "id": 1, "slug": "ifood", "nome": "iFood", "codigo": "01", "setor": "Delivery", "artigo": "o",
  "termos": ["ifood"], "hashtags": ["#ifood"], "handles": [], "canais": [], "videos": [],
  "idiomas": ["pt"], "ativa": true, "sensibilidade": 2.5, "cooldown": 45 }
```
Na escrita: `slug` é opcional (gerado do nome) e imutável depois de criado; `codigo` é completado
com zero à esquerda; hashtags ganham `#`; `sensibilidade` vai de 1,0 a 6,0; `cooldown` de 5 a 1440 min.

### Post
```json
{ "id": 449, "estacao": "ifood", "fonte": "bluesky", "tipo": "post|reply|comment|video",
  "texto": "…(até 600 caracteres)", "autor": "3b93", "criado": 1796047227574, "url": "https://…",
  "likes": 3, "reposts": 0, "replies": 1, "video": "título do vídeo pai ou null", "placa": null,
  "sentimento": { "rotulo": "pos|neu|neg", "score": -0.98, "probs": { "pos": 0.0, "neu": 0.02, "neg": 0.98 } },
  "peso": 1.23, "amplitude": 0.5, "impacto": 1.84 }
```
- `amplitude` = min(1; |score| × peso ÷ 2,4), onde peso = 1 + ln(1 + likes + 2·reposts) ÷ 3.
- `impacto` = (1 + ln(1 + likes + 2·reposts + replies)) × |score| (ordena a origem da crise).
- `fonte` **já existe** no Post (requisito 2.2 do novo plano atendido).

### Abalo (Crise)
```json
{ "id": "AB-01-261130-0002", "pk": 2, "estacao": "ifood", "estacaoNome": "iFood",
  "inicio": 1796047227574, "fim": null, "duracaoH": 0.4,
  "magnitude": 8.5, "zpico": 25.5, "metrica": "volume|taxa de negativos", "status": "ativo|monitorando|encerrado",
  "placa": 12, "placaNome": "entregas motoboy", "placaTermos": ["motoboy", "entregas motoboy", "entregas"],
  "negPico": 1.0, "negMedia": 0.38, "volPico": 26, "volMedia": 0.5, "unidadeVol": "em 15 minutos",
  "replicas": [ { "t": 1796049000000, "magnitude": 6.3 } ], "laudo": "parágrafo 1\n\nparágrafo 2\n\nparágrafo 3" }
```
Sem tópico calculado ainda, `placa` é `null` e `placaNome`/`placaTermos` vêm dos termos do próprio epicentro.

Campos adicionados no passo 5 (separação por fonte):
```json
{ "fonte": "combinado|bluesky|youtube", "participacao": { "bluesky": 0.82, "youtube": 0.18 }, "fonteDominante": "bluesky" }
```
- `fonte` = rede em que o abalo foi detectado; `combinado` = detecção sobre todas as redes (comportamento original).
- `participacao` = proporção das menções de cada rede no período do abalo (`null` em abalos anteriores ao passo 5).
- Sem o parâmetro `fonte`, `/api/abalos/` e o `historico` listam **só abalos combinados**, como antes.
  Abalos por fonte continuam acessíveis pelo código em `/api/abalos/<codigo>/`.

Nos eventos `abalo.novo` e `abalo.atualizado` (WebSocket), além dos campos acima:
`notificar` (bool) e `duplicadoDe` (código ou `null`). `notificar: false` significa que o mesmo
acontecimento já foi notificado pelo abalo gêmeo (combinado × por fonte) e o front não deve exibir aviso.

**Abalo detalhado** (`/api/abalos/<codigo>/`) = Abalo +
```json
{ "curva": { "pontos": [ { "t": 0, "vol": 3, "neg": 0.33 } ], "base": 0.5, "limite": 3.0, "passoMin": 15 },
  "epicentro": [ Post, … ],
  "topicos": [ { "nome": "entregas motoboy", "termos": ["…"], "share": 0.86 } ] }
```
`curva.pontos[].neg` é `null` em janelas sem post classificado (o gráfico interrompe a linha).

### Histórico (`/api/estacoes/<slug>/historico/`)
```json
{ "estacao": Estação,
  "horas": [ { "t": 0, "vol": 3, "esperado": 0.6, "neg": 0.3, "pos": 0.1, "abalo": null,
               "eng": 12, "indice": 0.0 } ],                                                    // 720 itens (30 dias × 24 h)
  "dias":  [ { "t": 0, "vol": 40, "neg": 12.0, "pos": 4.0 } ],                                  // 30 itens; neg/pos em contagem
  "abalos": [ Abalo, … ],                                                                        // mais recente primeiro
  "placas": [ { "id": "t12", "nome": "…", "termos": ["…"], "rotulo": "a · b · c", "serie": [30 inteiros],
                "volume": 12, "media7": 0.0, "crescimento": 0.4, "sentimento": 0.1, "hashtags": [],
                "exemplos": [ Post ×3 ], "janelaHoras": 24 } ],
  "hashtags": [ { "tag": "#ifood", "atual": 11, "media": 0.0, "crescimento": 2.2 } ],
  "termosEmAlta": [ { "termo": "motoboy", "atual": 6, "media_7d": 0.0, "crescimento": 1.2, "emergente": true } ],
  "composicao": { "pos": 0.11, "neu": 0.56, "neg": 0.33, "volume": 9 },                          // últimas 24 h
  "negEsperado": 0.26 }
```
- `horas[].abalo` é o índice do abalo em `abalos` que cobre a hora, ou `null`.
- `horas[].neg`/`pos` são proporções; sem posts classificados na hora, usam a base da estação.
- `horas[].eng` = engajamento da hora (curtidas + 2 × compartilhamentos + respostas).
- `horas[].indice` = índice de crise (magnitude 0–10) da hora: máximo das 4 janelas de 15 min, com a
  mesma regra do detector (`api/painel.py::indice_por_hora`, testado contra `analysis/sismologia.medir`).

### Status (`/api/status/`)
```json
{ "agora": 0,
  "bluesky": { "ultimoEvento": 0, "aoVivo": true },
  "youtube": { "ultimaColeta": 0, "cotaUsada": 117, "cotaLimite": 9000, "bloqueada": false } }
```
`aoVivo` = último evento do Jetstream há menos de 2 minutos.

---

## 4. WebSocket

Envelope de toda mensagem do servidor: `{"tipo": "<evento>", "dados": {...}}`.
O cliente não envia mensagens. Reconexão automática no cliente: espera de 1 s, 2 s, 4 s… até 8 s, com jitter.

### `ws/estacao/<slug>/`

| Evento | Quando | `dados` |
|---|---|---|
| `conexao` | ao conectar | `{estado: "aberta", modo: "push" \| "polling", estacao: slug}` |
| `recentes` | ao conectar (e a cada reconexão) | lista de **Post** dos últimos 240 s, já analisados |
| `post.novo` | post analisado | **Post** |
| `metricas.tick` | a cada 5 s (o primeiro logo ao conectar) | ver abaixo |
| `abalo.novo` | detector abriu abalo | **Abalo** + `evento: "novo"` + `epicentro: [Post ×5]` |
| `abalo.atualizado` | mudança de estado | **Abalo** + `evento: "intensificou" \| "replica" \| "monitorando" \| "encerrado"` + `epicentro` |
| `topicos.atualizados` | tarefa horária de tópicos | `{topicos: [{id, rotulo, volume, sentimento, crescimento}]}` |

Fechamento com código **4404** = estação inexistente (o cliente não tenta reconectar).

`metricas.tick`:
```json
{ "t": 0, "volume": 1, "porMinuto": 1, "taxaNeg": 0.0, "z": 0.0, "zVolume": 0.0, "zNegativos": 0.0,
  "magnitude": 0.0, "baseVolume": 0.6, "baseTaxaNeg": 0.38, "janelaMin": 15,
  "composicao": { "pos": 0.0, "neu": 1.0, "neg": 0.0 } }
```
`volume`, `taxaNeg`, `z` e `magnitude` são dos últimos 15 min; `porMinuto` é dos últimos 60 s;
`composicao` é `null` sem posts classificados.

Campo adicionado no passo 5: `por_fonte` = a mesma leitura separada por rede (todos os campos acima continuam):
```json
"por_fonte": { "bluesky": { "volume": 1, "taxaNeg": 0.0, "z": 0.0, "magnitude": 0.0, "baseVolume": 0.5, "baseTaxaNeg": 0.3 },
               "youtube": { … } }
```

### `ws/alertas/` (global, aberto em todas as telas)

| Evento | `dados` |
|---|---|
| `conexao` | `{estado: "aberta", modo: "push" \| "polling"}` |
| `abalos.ativos` | `{total, abalos: [Abalo]}` (ao conectar e após cada mudança). Desde o passo 5, um abalo por fonte só entra se a estação não tiver um abalo combinado aberto (um acontecimento conta uma vez). |
| `abalo.novo` | igual ao do canal da estação |
| `abalo.atualizado` | igual ao do canal da estação |

### Eventos sintéticos do cliente (não vêm do servidor)
`conexao` com `{estado: "caindo", tentativa, esperaMs}` ou `{estado: "fechada", motivo}`, emitidos pela
classe `CanalWS` de `static/js/dados/fonte.js`.

### Modos de entrega
- **push** (com `REDIS_URL`): análise e detector publicam nos grupos `estacao.<slug>` e `alertas`.
- **polling** (sem Redis): o consumer consulta o banco a cada 2 s (posts) e 4 s (alertas).
  Os mesmos eventos, no mesmo formato.

---

## 5. Camada de dados do front (`static/js/dados/fonte.js`)

Interface que as telas usam (todas as funções são assíncronas, exceto `conectar`/`alertas`):

| Função | Origem no modo `api` |
|---|---|
| `dados.estacoes()` | `GET /api/estacoes/` (cache de 30 s) |
| `dados.historico(slug)` | `GET /api/estacoes/<slug>/historico/` (cache de 30 s) |
| `dados.abalos()` | `GET /api/abalos/?dias=30` (cache de 30 s) |
| `dados.abalo(codigo)` | `GET /api/abalos/<codigo>/` (404 → `null`) |
| `dados.status()` | `GET /api/status/` |
| `dados.salvarEstacao(valores, slug?)` | `POST` ou `PATCH /api/estacoes/…` (limpa o cache) |
| `dados.conectar(slug)` | `ws/estacao/<slug>/` |
| `dados.alertas()` | `ws/alertas/` |

---

## Histórico de alterações

| Data | Branch | Alteração |
|---|---|---|
| 2026-11-30 | `etapa8-front-fontes` | Registro inicial do contrato (estado ao fim da etapa 7). |
| 2026-11-30 | `etapa8-front-fontes` | Passo 3: campos novos `horas[].eng` e `horas[].indice` no histórico; parâmetro `limite` em `recentes` e correção para devolver os posts **mais novos** da janela (antes, com janelas grandes, vinham os mais antigos); `?modo=simulador`. |
| 2026-11-30 | `etapa8-front-fontes` | Passo 3: novo front da Visão geral (`templates/app/visao.html`). O front antigo foi movido para `templates/legacy/` e `static/legacy/`; a antiga Sala saiu das rotas e as outras telas são servidas do legado até o passo 4. A camada de dados `static/js/dados/` continua compartilhada. |
| 2026-11-30 | `etapa8-front-fontes` | Passo 4: Marcas, Tópicos, Crises (lista e detalhe) e Comparativo no novo front, consumindo os mesmos endpoints. Nenhum endpoint ou evento novo. Links antigos `?estacao=` e `?estacoes=` continuam aceitos (convertidos para `marca`/`marcas`). Relatórios (`/laudo/<estacao>/`) segue no legado até o passo 8. O texto do relatório da crise é traduzido para o vocabulário da interface no front (`static/js/app/vocabulario.js`). |
| 2026-11-30 | `etapa8-front-fontes` | Passo 5 (back-end, só adições): `fonte`, `participacao`, `fonteDominante`, `notificar`, `duplicadoDe` nos abalos; `por_fonte` no `metricas.tick`; `abalos.ativos` deduplicado. `MetricWindow`, `Topic` e `Quake` ganharam `source` (vazio = combinado); `MetricWindow.objects` continua devolvendo só o combinado (`MetricWindow.todas` traz as linhas por fonte). Endpoints sem `fonte` respondem como antes. |
| 2026-11-30 | `etapa8-front-fontes` | Passo 6: parâmetro `fonte` em `/api/estacoes/<slug>/historico/` e `/api/abalos/` (antecipado do passo 7, porque as telas precisam dele); `historico` ganhou o campo `fonte`. Limites de requisição: 600/min sem login e 1200/min com login; o front repete pedidos recusados com 429 respeitando `Retry-After`. |
| 2026-12-01 | `etapa8-front-fontes` | Passo 7 (etapa 8): endpoints novos `posts`, `metricas`, `topicos`, `tendencias`, `comparativo`, `token`, `schema`, `docs`, `redoc`. Todos aceitam `fonte`; parâmetros inválidos devolvem 400 com a mensagem em português. Endpoints existentes sem mudança de comportamento. |
| 2026-12-01 | `etapa8-front-fontes` | Passo 8: Relatórios no novo front (`/laudo/<estacao>/`, impressão A4 e CSV); `/laudo/` redireciona para a primeira marca cadastrada. Barra de comando, replay (consome `/api/posts/` com `de`/`ate`), atalhos e modo apresentação só no front. Nenhum endpoint novo. Todo o front legado está fora das rotas. |
| 2026-12-01 | `etapa8-front-fontes` | Passo 9: modo demonstração. Comandos `popular_demo` (4 marcas fictícias, 30 dias nas duas redes, crises passadas pelo detector real; posts com prefixo `demo:`) e `simular --estacao --abalo-em --fonte bluesky\|youtube\|ambas` (injeta pelo pipeline real; prefixo `sim:`; `--limpar` remove). Nenhum endpoint novo nem mudança de formato. |
| 2026-12-01 | `etapa8-front-fontes` | Passo 10: só front e documentação. Barra de filtros dentro de `<header class="topo">`; no celular vira painel recolhível (botão de resumo). Link “Pular para o conteúdo”, contraste de `--texto-3` ≥ 4,5:1, axe-core sem violações em todas as telas. Documentação em `docs/` e `README.md`. Nenhum endpoint novo. |
