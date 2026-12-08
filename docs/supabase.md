# Usar o Supabase (PostgreSQL) como banco

O SISMO usa SQLite quando `DATABASE_URL` está vazio e PostgreSQL quando ela está preenchida. O Supabase é um PostgreSQL na nuvem, então basta trocar essa variável.

## 1. Pegar a connection string

1. Crie o projeto em https://supabase.com e anote a senha do banco.
2. Clique em **Connect** (ou abra **Project Settings > Database**).
3. Copie a string do **Transaction pooler** (porta 6543). Ela funciona em qualquer rede, inclusive sem IPv6:

```
postgresql://postgres.SEU_PROJETO:SUA_SENHA@aws-1-sa-east-1.pooler.supabase.com:6543/postgres
```

Não use a "Direct connection" (`db.SEU_PROJETO.supabase.co`): ela só funciona em redes com IPv6, e muitas redes de escola e de empresa não têm. O pooler funciona em IPv4.

Se a senha tiver caracteres especiais (`@`, `#`, `/`, `:`), troque-os pelo código de URL: `@` vira `%40`, `#` vira `%23`, `/` vira `%2F` e `:` vira `%3A`.

## 2. Configurar o `.env`

```
DATABASE_URL=postgresql://postgres.SEU_PROJETO:SUA_SENHA@aws-1-sa-east-1.pooler.supabase.com:6543/postgres
```

O `settings.py` faz sozinho os ajustes para o Supabase:

| Situação | Ajuste automático |
|---|---|
| Banco fora da máquina local | `sslmode=require` (conexão criptografada) |
| Porta 5432 (session pooler ou conexão direta) | uma conexão por requisição, sem acumular |
| Porta 6543 (transaction pooler) | sem prepared statements, sem cursores no servidor e sem reaproveitar conexões, como o pgBouncer exige |

Use a porta **6543**. No plano grátis, o session pooler (5432) aceita só 15 conexões simultâneas. Com o servidor, a coleta e a simulação rodando juntos, esse limite estoura e as telas passam a dar erro 500. O transaction pooler aguenta centenas de conexões.

## 3. Levar os dados do SQLite para o Supabase

Com o `DATABASE_URL` já preenchido:

```bash
python manage.py migrar_para_postgres
```

O comando:

1. cria as tabelas no Supabase (`migrate`);
2. copia marcas, posts, sentimentos, métricas, tópicos, crises, usuários (incluindo o admin) e agendamentos;
3. não altera o `db.sqlite3`, que fica como backup.

Se o Supabase já tiver dados, o comando para e não duplica nada. `--forcar` ignora essa checagem.

Sem dados antigos para levar, basta `python manage.py migrate`.

## Região do projeto e velocidade

Cada consulta viaja até o datacenter do Supabase. Medido a partir do Brasil (ida e volta na rede):

| Região do projeto | Ida e volta |
|---|---|
| South America (São Paulo), `sa-east-1` | cerca de 5 ms |
| East US (N. Virginia), `us-east-1` | cerca de 130 ms |

Ao criar o projeto, escolha **South America (São Paulo)**.

## Sem internet: plano B automático

O `INICIAR.bat` tenta conectar ao Supabase. Se não conseguir, ele avisa na tela e abre com a cópia local (`db.sqlite3`), e a apresentação continua. O arquivo `.banco_local` marca essa situação para todos os processos, inclusive o `DEMONSTRACAO.bat`. Ele é apagado na próxima vez que o Supabase estiver acessível.

A cópia local tem os dados do momento da migração. Dados coletados depois disso ficam só no Supabase.

## 4. Rodar

Rode `INICIAR.bat` normalmente. Todos os processos (servidor, Jetstream e agendador) passam a ler e gravar no Supabase. Para voltar ao SQLite, deixe `DATABASE_URL=` vazio.

## Testado

A migração foi testada com um PostgreSQL local. Todas as tabelas ficaram com as mesmas contagens (434 posts, 286 janelas de métricas, 1187 vínculos de tópicos e o usuário admin). As telas e a API responderam 200, e a suíte de testes passou com o banco em PostgreSQL.
