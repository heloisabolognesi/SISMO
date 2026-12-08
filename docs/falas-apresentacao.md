# Falas da apresentação — SISMO (2 pessoas)

**Duração:** cerca de 12 minutos, mais as perguntas.

**Quem faz o quê:**
- **Pessoa 1:** problema, solução e demonstração das telas.
- **Pessoa 2:** como funciona por dentro, crise ao vivo e encerramento.

Enquanto uma fala, a outra cuida do computador.

**Antes de começar:**
- Deixe aberto o link https://sismo-s66v.onrender.com, ou o `INICIAR.bat` se for usar o PC.
- Deixe o `DEMONSTRACAO.bat` pronto para a crise ao vivo.

---

## 1. Abertura e problema — Pessoa 1 (1,5 min)

> Boa noite. Nós somos [nomes] e vamos apresentar o **SISMO**, um sistema de monitoramento de reputação de marcas nas redes sociais.
>
> Hoje uma crise de imagem nasce e explode em poucas horas. Um vídeo viral no YouTube ou uma onda de reclamações no Bluesky. Quando a empresa percebe, o estrago já está feito.
>
> As ferramentas que fazem esse monitoramento existem, mas são caras e fechadas. A pergunta do nosso trabalho foi: **dá para detectar uma crise de reputação automaticamente, em tempo real, e avisar a equipe antes que ela cresça?**

## 2. A solução — Pessoa 1 (1,5 min)

> O SISMO acompanha o que se fala sobre uma marca em duas redes: o **Bluesky**, em tempo real, e os **comentários do YouTube**.
>
> Para cada menção, o sistema faz quatro coisas:
> 1. **Classifica o sentimento** — positivo, neutro ou negativo.
> 2. **Descobre os assuntos** em alta, por exemplo "entrega atrasada" ou "app travando".
> 3. **Detecta crises**, ou seja, um pico fora do normal de menções ou de reclamações.
> 4. **Avisa na hora**, na tela e por e-mail, dizendo **em qual rede a crise começou**.
>
> Para o trabalho, monitoramos três marcas reais: **iFood, Nubank e Correios**. O nome vem de sismógrafo: o sistema mede "abalos" na reputação, como um sismógrafo mede terremotos.

## 3. Demonstração das telas — Pessoa 1 (3 min)

*(Pessoa 2 conduz o mouse; Pessoa 1 fala.)*

> **Visão geral:** aqui está o volume de menções da marca, o sentimento ao longo do tempo e o índice de crise de 0 a 10. São dados reais, coletados pelo sistema.
>
> Podemos filtrar por rede: **Combinado**, só **Bluesky**, só **YouTube**, ou **Lado a lado** para comparar as duas. *(mostrar o filtro)*
>
> Dá para **arrastar no gráfico** para dar zoom num período. *(arrastar)*
>
> **Tópicos:** os assuntos que mais aparecem, e quais estão crescendo.
>
> **Comparativo:** as três marcas juntas — quem está com mais menções e mais reclamações.
>
> **Relatórios:** o sistema gera um relatório pronto para imprimir em A4 ou exportar em planilha.
>
> E tudo funciona também no celular e no tema escuro.

## 4. Como funciona por dentro — Pessoa 2 (3 min)

> Agora vou explicar o que acontece por trás.
>
> **Coleta.** No Bluesky usamos o **Jetstream**, um fluxo público com todos os posts da rede em tempo real. Cada post é comparado com os termos das marcas. No YouTube usamos a **API oficial**, que tem um limite diário de uso. Por isso o sistema controla o consumo e para sozinho antes de estourar.
>
> **LGPD.** Não guardamos quem escreveu. O autor vira um código embaralhado (hash SHA-256), que permite contar pessoas diferentes sem saber quem são.
>
> **Sentimento.** Usamos um modelo de inteligência artificial chamado **BERTweet**, treinado com textos de redes sociais em português. Ele entende gíria e abreviação, como "mt ruim" ou "travou dnv".
>
> **Assuntos.** Usamos **TF-IDF com NMF**, uma técnica que agrupa as palavras que aparecem juntas. Ela mostra cada assunto como uma lista de palavras, fácil de entender.
>
> **Detecção de crise — a parte principal.** Não usamos um limite fixo, porque 100 menções é muito para uma marca pequena e nada para o Nubank. O sistema compara cada intervalo de 15 minutos com **o mesmo horário dos últimos 7 dias**. Afinal, muito movimento num domingo à noite é normal; às 4 da manhã de terça, não. A diferença vira um índice de **0 a 10**, como uma escala de terremoto. Acima de 3,3, abre um alerta.
>
> O detector roda **por rede e no total**. Uma crise que começa num vídeo viral do YouTube pode ficar escondida no total geral, mas aparece no recorte do YouTube.
>
> **Tecnologias:**
> - Python com **Django** no servidor;
> - **WebSocket** para os alertas ao vivo;
> - banco **PostgreSQL** no **Supabase**;
> - o sistema fica **online 24 horas** no **Render**.
>
> O projeto tem **88 testes automatizados**.

## 5. Crise ao vivo — Pessoa 2 (2 min)

*(Pessoa 1 abre o `DEMONSTRACAO.bat`, opção 1, logo no começo da parte 4, para dar tempo.)*

> Para mostrar o detector funcionando, vamos simular uma crise agora. O sistema vai receber uma rajada de reclamações sobre o iFood começando no YouTube. Essas menções passam pelo mesmo caminho de um post real: sentimento, métricas e detector.
>
> *(quando o alerta aparecer)* Aqui está: o alerta apareceu sozinho, com o índice de crise, o assunto e a **rede de origem: YouTube**.
>
> *(abrir a crise)* Cada crise tem um **relatório automático** e um **replay**, que mostra como ela evoluiu minuto a minuto.
>
> Essas menções simuladas ficam marcadas e são apagadas depois da apresentação. Os dados reais não são afetados.

## 6. Encerramento — Pessoa 2 (1 min)

> Para concluir: o SISMO **coleta** menções reais de duas redes, **entende** o sentimento e os assuntos, e **detecta crises** comparando com o comportamento normal de cada marca. Ele avisa em tempo real de onde a crise veio.
>
> Como próximos passos, o sistema pode receber mais redes, como Instagram e Reddit, e alertas por WhatsApp.
>
> O sistema está online no endereço que deixamos aqui, e o código está no GitHub. Obrigado! Ficamos à disposição para perguntas.

---

## Perguntas prováveis da banca (quem responde)

| Pergunta | Quem | Resposta curta |
|---|---|---|
| Por que Bluesky e não Twitter/X? | P2 | A API do X ficou paga e cara. O Bluesky tem fluxo público e gratuito em tempo real. |
| Qual a precisão do sentimento? | P2 | O BERTweet é um modelo publicado e avaliado em pesquisa para português. Ironia ainda é um limite de qualquer modelo. |
| A versão online usa o mesmo modelo? | P2 | A hospedagem gratuita tem pouca memória, então lá roda um classificador por dicionário de palavras. A versão completa, com BERTweet, roda localmente. |
| Como evita alarme falso? | P2 | Compara com o mesmo horário dos últimos 7 dias. Com pouco volume, um desvio mínimo impede que 2 ou 3 menções virem crise. E uma mesma crise não gera vários alertas. |
| E se a internet cair na apresentação? | P1 | O sistema abre com uma cópia local dos dados, e a simulação de crise funciona offline. |
| Quanto custa manter? | P1 | Zero: hospedagem, banco e APIs nos planos gratuitos. |
| E a LGPD? | P2 | Não guardamos o autor, só um código embaralhado, e usamos apenas conteúdo público. |
| Por que não usaram ChatGPT para classificar? | P2 | Seria lento e caro para cada menção, e os dados iriam para terceiros. O modelo próprio roda sem custo. |
