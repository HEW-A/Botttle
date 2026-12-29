# Botttle

Python(Flask) + Nuxt4 + Supabase で構成する CtoC マーケット風 Web アプリケーション。

## 全体構成

```
project-root/
├── backend/        # Flask アプリケーション
│   ├── rag/        # RAG（資料のテキスト抽出・チャンク化・埋め込み・検索・回答生成・会話履歴）
│   └── bot_chat/   # チャットボットと会話するAPI
├── frontend/       # Nuxt4 フロントエンド
└── supabase/       # Supabase の設定とマイグレーション
```

## 環境変数の設定（backend）

`backend/.env.example` をコピーして `backend/.env` を作成し、値を設定します（`.env` は Git 管理対象外です）。

```bash
cd backend
cp .env.example .env
```

| 変数名                  | 説明                                                                                 | 既定値           |
| ----------------------- | ------------------------------------------------------------------------------------ | ---------------- |
| `SUPABASE_URL`          | Supabase のプロジェクトURL                                                           | （必須）         |
| `SUPABASE_SECRET_KEY`   | Supabase の secret キー                                                              | （必須）         |
| `EMBED_PROVIDER`        | 埋め込み（ベクトル化）の方法。`local`（PCで動かす・無料）/ `openai`                  | `local`          |
| `OPENAI_API_KEY`        | OpenAI の API キー。`EMBED_PROVIDER` か `LLM_PROVIDER` が `openai` のときだけ必要    | （空）           |
| `LLM_PROVIDER`          | 回答生成の方法。`ollama`（PCで動かす・無料）/ `openai`                               | `ollama`         |
| `OLLAMA_MODEL`          | Ollama で使うモデル                                                                  | `gemma4:e4b`     |
| `OPENAI_CHAT_MODEL`     | OpenAI で使うチャットモデル                                                          | `gpt-6-luna`     |
| `RAG_REASONING_EFFORT`  | OpenAI の推論モデルの推論量（`none` / `low` / `medium` / `high` など）。推論しないモデルでは空にする | `none` |

その他、`OLLAMA_URL`（既定 `http://localhost:11434`）、`OLLAMA_NUM_CTX`、`LOCAL_EMBED_DEVICE`、
`RAG_MAX_CONTEXT_CHARS` などで細かい調整ができます。詳しくは `backend/rag/config.py` を参照してください。

> **注意**：`RAG_REASONING_EFFORT` は、推論に対応していないモデルを使うときは空（`RAG_REASONING_EFFORT=`）にしてください。
> 空にしないと reasoning の指定を受け付けずにエラーになります。

## RAG の準備

ボット作成時にアップロードされた資料（PDF / TXT / Markdown）は、チャンク化・ベクトル化されて `bot_chunk` テーブルに保存されます。
チャットではこのチャンクを検索し、その内容をもとに回答を生成します。

### マイグレーションの適用

`supabase/migrations/` 配下のマイグレーションを、**古いものから順にすべて適用**してください。
後のマイグレーションは前のマイグレーションで作ったテーブルを前提にしているため、一部だけ適用すると失敗します。

**ローカルの Supabase を使う場合**

```bash
supabase start          # ローカルの Supabase を起動
supabase migration up   # まだ適用していないマイグレーションを順番に適用する
```

うまく適用できない場合は、DBを作り直してすべて適用し直します（ローカルDBのデータはすべて消えます）。

```bash
supabase db reset
```

**リモート（共有）の Supabase を使う場合**

```bash
supabase db push        # まだ適用していないマイグレーションを順番に適用する
```

> RAG とチャット機能で追加したマイグレーションは次の 2 本です。既存の環境を更新するときの確認に使ってください。
>
> - `20261212000000_create_bot_chunk.sql`（pgvector 拡張・`bot_chunk` テーブル・検索関数）
> - `20261212000001_add_conversation_summary.sql`（会話履歴の要約列・索引）


### ローカルで動かす場合（既定）

- **埋め込み**：`intfloat/multilingual-e5-small`（sentence-transformers）を使います。
  初回起動時にモデルのダウンロードが走るため、少し時間がかかります。
  backend 起動時にモデルを先読みするので、最初のアップロードや質問で待たされることはありません。
- **回答生成**：[Ollama](https://ollama.com/) をインストールし、モデルを取得しておきます。

```bash
ollama pull gemma4:e4b
```

### OpenAI を使う場合

`.env` で `EMBED_PROVIDER=openai` や `LLM_PROVIDER=openai` を指定し、`OPENAI_API_KEY` を設定してください。

> **注意**：埋め込みの方法（`local` / `openai`）を切り替えると、保存済みのベクトルとは次元が異なるため検索できません。
> 切り替えた場合は、後述の `POST /api/bots/<chatbot_id>/reindex` で資料を取り込み直してください。

RAG の読み込みに失敗した場合（設定ミスやライブラリ不足など）でも、チャットAPI以外の API は起動します。
その場合はログに「チャットAPIを読み込めなかったため、チャットAPIなしで起動します」と出力されます。

## 起動確認手順（backend）

```bash
cd backend

# 初回のみ：仮想環境を作成
python3 -m venv .venv

# 仮想環境を有効化
source .venv/bin/activate      # Windowsの場合: .venv\Scripts\activate

# 依存関係のインストール（PyMuPDF / sentence-transformers / openai / requests などを含む）
pip install -r requirements.txt

# 起動
python app.py
# → http://127.0.0.1:5000/api/health が {"status": "ok"} を返せばOK
# → http://127.0.0.1:5000/api/auth/health なども {"status": "ok", "domain": "auth"} を返す

# 作業終了時は仮想環境を抜ける
deactivate
```

### 各ドメインの疎通確認エンドポイント

| ドメイン       | エンドポイント                       |
| -------------- | ------------------------------------ |
| auth           | `GET /api/auth/health`               |
| bot_creation   | `GET /api/bots/health`               |
| botarena       | `GET /api/botarena/health`           |
| users          | `GET /api/users/health`              |
| common         | `GET /api/common/health`             |

### チャットAPI（bot_chat）

`bot_creation` と同じ `/api/bots` 配下に登録しています。いずれもログインが必要です。
ボットの作成者は、購入していなくても自分のボットを使えます（テストページ `/chatbot/<chatbot_id>/test` で使います）。

| メソッド・エンドポイント                                                  | 説明                                                                 | 利用できるユーザー         |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------- |
| `GET /api/bots/<chatbot_id>/chat-info`                                    | チャット画面の上部に出すボットの情報（名前・サムネイル・作成者か）   | ボットの作成者・購入者     |
| `POST /api/bots/<chatbot_id>/ask`                                         | 質問を送ると、RAG で資料を検索して回答を返す                         | ボットの作成者・購入者     |
| `GET /api/bots/<chatbot_id>/conversations`                                | 自分の会話の一覧（新しい順。最初の質問をタイトルとして返す）         | ボットの作成者・購入者     |
| `GET /api/bots/<chatbot_id>/conversations/<conversation_id>/messages`     | 会話のメッセージ一覧（古い順）                                       | ボットの作成者・購入者     |
| `POST /api/bots/<chatbot_id>/reindex`                                     | 登録済みの資料を RAG 用に取り込み直す                                | ボットの作成者のみ         |

`chat-info` は、出品を取り下げたボットや下書きのボットでも返します（商品詳細の API は出品中のボットしか返さないため、チャット画面ではこちらを使います）。

```jsonc
// GET /api/bots/<chatbot_id>/chat-info のレスポンス
{ "chatbot_id": "...", "bot_name": "...", "thumbnail_url": "...", "is_creator": false }

// GET /api/bots/<chatbot_id>/conversations のレスポンス
// title は最初の質問（改行や連続した空白はまとめ、50文字を超えたら切り詰めて「…」を付ける）
{ "conversations": [ { "conversation_id": "...", "created_at": "...", "title": "初期設定の手順を教えて" } ] }
```

`POST /api/bots/<chatbot_id>/ask` のリクエスト・レスポンス例：

```jsonc
// リクエスト（conversation_id を省略すると新しい会話を始める）
{ "question": "初期設定の手順を教えて", "conversation_id": "..." }

// レスポンス
{
  "answer": "...",
  "sources": [ ... ],          // 回答の根拠にした資料
  "conversation_id": "...",
  "incomplete": false          // 回答が途中で切れた場合は true
}
```

会話が長くなると、直近のメッセージだけを残して古いメッセージを要約し、`conversations.summary` に保持します。

## 起動確認手順（frontend）

```bash
cd frontend

# 依存関係のインストール
npm install

# 起動
npm run dev
# → http://127.0.0.1:3000 にアクセスすると "Backend status: ok" が表示されればOK
#   （backend が未起動の場合は "接続失敗" と表示される）
#   ※ Cookie(SameSite=Lax)を使う認証の都合上、"localhost"ではなく"127.0.0.1"でアクセスすること
#     （backendのCORS許可オリジンも127.0.0.1に合わせている）
```

frontend は `runtimeConfig.public.apiBase`（デフォルト `http://127.0.0.1:5000`）を通じて backend の
`GET /api/health` を呼び出します。接続先を変更したい場合は環境変数で上書きできます。

```bash
NUXT_PUBLIC_API_BASE=http://127.0.0.1:8000 npm run dev
```

## テスト実行

```bash
# backend側のテスト実行
cd backend
source .venv/bin/activate      # Windowsの場合: .venv\Scripts\activate
pytest

# RAG・チャット機能のテストだけを実行する場合
pytest tests/test_rag.py tests/test_rag_chat.py

# frontend側のテスト実行
cd frontend
npm run test
```

## 備考

- `backend/` の各ドメインフォルダにある `test.py` は Blueprint 登録パターンを示すサンプルです。
  実際の開発では `routes.py` 等に置き換えて実装していく想定です。
- `frontend/app/pages/` 配下には疎通確認用の最小限の `index.vue` を配置しています。
- ボット作成時の資料の取り込みに失敗した場合、その資料の保存（`bot_pdf` と Storage）は取り消され、
  失敗理由（文字を読み取れない PDF か、サーバー側の問題か）がレスポンスの `failed` に入ります。