# Modelo de dados (DER)

Diagrama em Mermaid (o GitHub renderiza direto). Os nomes das tabelas seguem o padrão do Django: `<app>_<modelo>`.

```mermaid
erDiagram
    STATION ||--o{ POST : "menciona"
    STATION ||--o{ METRIC_WINDOW : "agrega"
    STATION ||--o{ TOPIC : "tem"
    STATION ||--o{ QUAKE : "sofre"
    STATION |o--o{ QUOTA_USAGE : "consome"
    POST ||--o| SENTIMENT : "classificado em"
    POST |o--o{ POST : "comentário de (parent_video)"
    POST ||--o{ POST_TOPIC : ""
    TOPIC ||--o{ POST_TOPIC : ""
    TOPIC |o--o| TOPIC : "anterior (previous)"
    QUAKE }o--o{ POST : "epicentro"
    QUAKE }o--o{ TOPIC : "tópicos envolvidos"
    QUAKE ||--o{ REPLICA : "picos secundários"
    QUAKE ||--o{ NOTIFICATION : "gera"
    USER |o--o{ NOTIFICATION : "recebe"

    STATION {
        int id PK
        string name
        string slug UK
        string code "2 dígitos"
        string article
        string sector
        json terms
        json hashtags
        json bluesky_handles
        json youtube_channel_ids
        json youtube_video_ids
        json languages
        bool active
        float alert_z_threshold
        int alert_cooldown_minutes
        bool alert_email
        json alert_recipients
    }
    POST {
        int id PK
        string source "bluesky | youtube"
        string external_id "único por marca e fonte"
        int station_id FK
        string kind "post | reply | video | comment"
        text text
        string language
        string author_hash "SHA-256 + salt"
        string url
        datetime created_at
        datetime collected_at
        int likes
        int reposts
        int replies
        bigint views
        int parent_video_id FK
        json raw
    }
    SENTIMENT {
        int id PK
        int post_id FK "1:1"
        string label "pos | neu | neg"
        float prob_pos
        float prob_neu
        float prob_neg
        float score "-1 a +1"
        string model_name
    }
    METRIC_WINDOW {
        int id PK
        int station_id FK
        string source "vazio = combinado"
        datetime window_start "15 min"
        int volume
        int pos_count
        int neu_count
        int neg_count
        bigint engagement
        float avg_score
    }
    TOPIC {
        int id PK
        int station_id FK
        string source "vazio = combinado"
        string label
        json terms
        datetime window_start
        datetime window_end
        int volume
        float avg_sentiment
        int previous_id FK
        float growth
    }
    POST_TOPIC {
        int id PK
        int post_id FK
        int topic_id FK
        float weight
    }
    QUAKE {
        int id PK
        int station_id FK
        string source "vazio = combinado"
        datetime started_at
        datetime ended_at
        float magnitude "índice 0-10"
        float peak_z
        string trigger_metric "volume | neg_rate"
        string status "ativo | monitorando | encerrado"
        int volume_peak
        float volume_baseline
        float neg_rate_peak
        float neg_rate_baseline
        datetime last_anomalous_at
        text report
        json participation "fatia de cada rede"
    }
    REPLICA {
        int id PK
        int quake_id FK
        datetime occurred_at
        float magnitude
        float peak_z
    }
    NOTIFICATION {
        int id PK
        int quake_id FK
        string channel "interno | email"
        string event "novo | replica | encerrado"
        string recipient
        int user_id FK
        datetime sent_at
        bool read
        text error
    }
    QUOTA_USAGE {
        int id PK
        string api
        string endpoint
        int units
        date date "fuso do Pacífico"
        datetime called_at
        int station_id FK
        string detail
    }
    COLLECTOR_STATE {
        int id PK
        string key UK
        json value
        datetime updated_at
    }
```

## Observações

- **Separação por rede (`source`).** `MetricWindow`, `Topic` e `Quake` guardam uma linha para o total (Combinado, `source` vazio) e uma para cada rede. O gerenciador padrão `MetricWindow.objects` devolve só o Combinado, para manter o código antigo funcionando; `MetricWindow.todas` devolve tudo.
- **Unicidade.** `Post (station, source, external_id)`; `PostTopic (post, topic)`; `MetricWindow (station, source, window_start)`; `Sentiment.post` é 1:1.
- **Epicentro.** Posts mais engajados e negativos da janela que disparou a crise (N:N com `Post`).
- **`CollectorState`** guarda cursores das coletas (último cursor do Jetstream, página de busca etc.) e não se relaciona com as outras tabelas.
- **`QuotaUsage`** usa a data no fuso do Pacífico porque é assim que o Google zera a cota do YouTube.
- **Dados de demonstração** usam `external_id` com prefixo `demo:` (histórico) ou `sim:` (simulação ao vivo).
