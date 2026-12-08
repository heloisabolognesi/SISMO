# Roteiro da apresentação

## Antes do dia

- **Deixe a coleta rodando por pelo menos 7 dias.** O índice de crise compara o volume atual com o mesmo horário nos 7 dias anteriores. Com menos histórico a linha de base fica fraca e o painel mostra poucos dados.
  - `INICIAR.bat` sobe o servidor, o Jetstream (Bluesky ao vivo) e o agendador (busca no Bluesky, YouTube, análise e detecção de crises).
  - Se o computador reiniciar, abra o `INICIAR.bat` de novo.
- Na véspera, confira se o painel mostra menções recentes das três marcas (iFood, Nubank e Correios).
- Teste uma vez a crise simulada (passo 3 abaixo) e limpe em seguida.

## No dia

1. **Abrir o sistema.** Dê dois cliques no `INICIAR.bat`. O painel abre sozinho em http://127.0.0.1:8000.
   - O banco é o PostgreSQL do Supabase (região São Paulo). Se a sala estiver sem internet, o `INICIAR.bat` avisa na tela e abre com a cópia local dos dados. A apresentação continua normalmente, mas sem coleta ao vivo.
   - Se clicar no `INICIAR.bat` de novo com o sistema aberto, ele só reabre o painel; não duplica nada.
2. **Mostrar os dados reais.** Mostre a Visão geral, as Marcas, os Tópicos e o Comparativo. Use o filtro de fonte (Combinado, Bluesky, YouTube, Lado a lado) e selecione um trecho arrastando o gráfico.
3. **Simular uma crise ao vivo.** Abra o `DEMONSTRACAO.bat` e escolha a opção **1**.
   - O padrão é iFood, com a crise começando no YouTube.
   - A rajada começa 1 minuto depois de o modelo carregar. Cerca de 20 a 40 segundos depois, o alerta aparece na tela ("rede dominante: YouTube", com o assunto da crise) e a crise surge na aba Crises.
   - Abra a crise para mostrar o relatório automático e o replay.
4. **Relatórios.** Gere o relatório (impressão A4 ou CSV).
5. **API.** Se perguntarem, mostre a documentação em http://127.0.0.1:8000/api/docs/.

## Depois da apresentação

Rode o `DEMONSTRACAO.bat`, opção **2**, ou o comando `python manage.py simular --limpar`. Isso apaga só os posts e as crises simulados; os dados reais ficam.

## Se algo der errado

| Problema | O que fazer |
|---|---|
| Painel vazio | Confira se o `INICIAR.bat` está aberto e se há internet. Sem internet, use `--sem-coleta`. |
| Porta 8000 ocupada | Feche a outra janela do `INICIAR.bat` ou reinicie o computador. |
| A crise simulada não aparece | Espere até 2 minutos depois de escolher a opção 1. A simulação roda o detector sozinha; basta o painel estar aberto. |
| Aviso de "BANCO LOCAL" ao abrir | Sem internet ou Supabase fora do ar. O painel funciona com a cópia local; a simulação também. |
| Sobrou crise simulada no painel | `DEMONSTRACAO.bat`, opção 2. |

## Área administrativa

O Django Admin fica em http://127.0.0.1:8000/admin/. Use-o para mostrar o modelo de dados (marcas, textos, métricas e crises).
