# Requisitos do SISMO

SISMO é uma plataforma web que monitora o que se diz sobre marcas no **Bluesky** e no **YouTube**, mede o sentimento das menções, descobre os assuntos em alta e detecta **crises de reputação** (picos anormais de volume ou de menções negativas), avisando a equipe em tempo real.

Notação: **RF** = requisito funcional, **RNF** = requisito não funcional, **RN** = regra de negócio. Prioridade: **E** essencial, **I** importante, **D** desejável.

## Requisitos funcionais

### Marcas e coleta

| Código | Requisito | Prioridade |
|---|---|---|
| RF01 | Cadastrar, editar e desativar marcas (nome, código de 2 dígitos, setor, termos, hashtags, perfis do Bluesky, canais e vídeos do YouTube, idiomas). | E |
| RF02 | Coletar posts do Bluesky em tempo real (Jetstream) e por busca periódica (a cada 15 min). | E |
| RF03 | Coletar comentários de vídeos do YouTube (descoberta de vídeos a cada 6 h, comentários a cada 20 min). | E |
| RF04 | Atualizar métricas de engajamento (curtidas, compartilhamentos, respostas, visualizações) dos posts coletados. | I |
| RF05 | Controlar a cota diária da API do YouTube e parar a coleta ao atingir o limite configurado. | E |
| RF06 | Mostrar o estado de cada fonte (ao vivo, parada, cota) na barra lateral. | I |

### Análise

| Código | Requisito | Prioridade |
|---|---|---|
| RF07 | Classificar o sentimento de cada menção (positivo, neutro, negativo) com probabilidades e score de −1 a +1. | E |
| RF08 | Agregar as menções em janelas de 15 min (volume, contagem por sentimento, engajamento, score médio), no total e por rede. | E |
| RF09 | Descobrir tópicos (TF-IDF + NMF) a cada hora e calcular o crescimento em relação à janela anterior. | E |
| RF10 | Listar hashtags e termos em alta. | I |

### Crises

| Código | Requisito | Prioridade |
|---|---|---|
| RF11 | Detectar crises por anomalia de volume ou de taxa de negativos em relação à linha de base de 7 dias no mesmo horário. | E |
| RF12 | Calcular o **índice de crise** (0 a 10) e acompanhar o ciclo de vida: ativa → monitorando → pico secundário → encerrada. | E |
| RF13 | Detectar crises no total (Combinado) e separadamente no Bluesky e no YouTube, informando a **origem da crise** e a participação de cada rede. | E |
| RF14 | Registrar os posts do epicentro e os tópicos envolvidos em cada crise. | E |
| RF15 | Gerar automaticamente um relatório em texto ao encerrar a crise. | I |
| RF16 | Notificar crises novas e intensificações por e-mail e na interface (tempo real), sem alertas duplicados entre Combinado e rede. | E |
| RF17 | Reproduzir a evolução de uma crise minuto a minuto (replay). | D |

### Interface

| Código | Requisito | Prioridade |
|---|---|---|
| RF18 | Visão geral com indicadores, série de menções por sentimento, índice de crise, feed ao vivo e tópicos em alta. | E |
| RF19 | Filtrar todas as telas por marca, fonte (Combinado, Bluesky, YouTube, Lado a lado) e período (24 h, 7 dias, 30 dias, personalizado). | E |
| RF20 | Filtrar a tela por um intervalo arrastando o gráfico (seleção sincronizada entre gráficos). | I |
| RF21 | Comparar marcas (volume, sentimento, crises) em gráficos múltiplos e dispersão. | I |
| RF22 | Emitir relatório da marca no período para impressão (A4/PDF) e exportar CSV. | E |
| RF23 | Barra de comando (Ctrl K) para navegar e filtrar pelo teclado; atalhos de teclado e modo apresentação. | D |
| RF24 | Tema claro e escuro. | D |

### API e demonstração

| Código | Requisito | Prioridade |
|---|---|---|
| RF25 | Oferecer API REST documentada (OpenAPI/Swagger) para marcas, posts, métricas, tópicos, tendências, comparativo e crises, com o parâmetro `fonte`. | E |
| RF26 | Autenticar a API por sessão ou token. | I |
| RF27 | Gerar dados de demonstração (marcas fictícias com 30 dias de histórico) e simular uma crise ao vivo numa rede escolhida. | I |

## Requisitos não funcionais

| Código | Requisito |
|---|---|
| RNF01 | **Desempenho:** telas principais carregam em menos de 2 s com 30 dias de dados de uma marca; janelas de métricas pré-calculadas. |
| RNF02 | **Tempo real:** eventos de crise chegam à interface em até 5 s após a detecção (WebSocket, com polling como reserva). |
| RNF03 | **Privacidade (LGPD):** autores guardados apenas como hash SHA-256 com salt; nenhum dado pessoal exibido. |
| RNF04 | **Segurança:** chaves de API só em variáveis de ambiente (`.env` fora do Git); CSRF ativo; limite de requisições na API (600/min anônimo, 1200/min autenticado). |
| RNF05 | **Acessibilidade:** WCAG 2.1 AA — contraste mínimo 4,5:1 nos dois temas, navegação completa por teclado, foco visível, marcos de página, link “Pular para o conteúdo”, redes diferenciadas por forma além da cor, respeito a `prefers-reduced-motion`. |
| RNF06 | **Responsividade:** uso em telas a partir de 360 px sem rolagem horizontal da página; filtros em painel recolhível no celular. |
| RNF07 | **Portabilidade:** roda localmente com SQLite e sem Redis, ou em Docker com PostgreSQL, Redis, Celery e Daphne. |
| RNF08 | **Manutenibilidade:** testes automatizados (pytest) para coleta, análise, detecção, API, tempo real, demonstração e front. |
| RNF09 | **Compatibilidade:** mudanças no back-end são só aditivas; chamadas sem `fonte` respondem como antes. |
| RNF10 | **Idioma:** interface, mensagens de erro da API e relatórios em português do Brasil. |

## Regras de negócio

| Código | Regra |
|---|---|
| RN01 | Um post entra numa marca quando contém um termo, hashtag ou perfil cadastrado e está num idioma aceito. |
| RN02 | Índice de crise: `M = min(10, 2,6 · ln(1 + z))`, onde `z` é o desvio do volume (ou da taxa de negativos) em relação à base. |
| RN03 | Só há alerta com pelo menos 5 menções na janela e `z` acima do limite da marca (padrão 2,5). |
| RN04 | Depois de encerrada, uma nova crise da mesma marca só é aberta após o intervalo de espera (padrão 60 min). |
| RN05 | Uma crise por rede e a crise do Combinado no mesmo período são “gêmeas”: só uma gera notificação. |
| RN06 | Dados sintéticos têm prefixo próprio (`demo:` e `sim:`) e nunca são gravados em marcas reais. |
