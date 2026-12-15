-- =========================================================
-- RAG用チャンクテーブル
-- ローカル（e5: 384次元）と OpenAI（1536次元）の埋め込みを別の列に持つ
-- =========================================================

create extension if not exists vector;

create table if not exists public.bot_chunk (
    chunk_id          uuid primary key default gen_random_uuid(),
    chatbot_id        uuid not null
                      references public.chatbot (chatbot_id) on delete cascade,
    pdf_id            uuid not null
                      references public.bot_pdf (pdf_id) on delete cascade,
    chunk_index       integer not null,              -- ファイル内での順番
    page              integer,                       -- ページ番号（txt・文書情報は null）
    is_doc_info       boolean not null default false,-- 文書情報チャンクなら true
    content           text not null,                 -- チャンク本文
    embedding_local   vector(384),                   -- intfloat/multilingual-e5-small
    embedding_openai  vector(1536),                  -- text-embedding-3-small
    embedding_model   text not null,                 -- 作成に使ったモデル名（再取り込み判定用）
    created_at        timestamptz not null default now(),
    unique (pdf_id, chunk_index),
    check (embedding_local is not null or embedding_openai is not null)
);

-- ボット単位で絞り込むため
create index if not exists bot_chunk_chatbot_id_idx
    on public.bot_chunk (chatbot_id);

-- ベクトル用の HNSW インデックスは作らない。
-- HNSW は全ボットのチャンクから近い ef_search 件（初期値40件）を先に取り、そのあとで
-- chatbot_id を絞り込むため、他のボットのチャンクが多いと結果が0件になることがある。
-- 1つのボットのチャンクは多くても数千件なので、下の検索関数では chatbot_id で絞ってから
-- 全件で距離を計算する（bot_chunk_chatbot_id_idx が効く）。

-- バックエンド（secret キー）からだけ触る前提。ポリシーは作らない
alter table public.bot_chunk enable row level security;

-- =========================================================
-- 検索用の関数（retriever.py から rpc で呼ぶ）
-- =========================================================

create or replace function public.match_bot_chunks_local(
    p_chatbot_id    uuid,
    query_embedding vector(384),
    match_count     integer default 10,
    p_pdf_id        uuid default null
)
returns table (
    chunk_id    uuid,
    pdf_id      uuid,
    file_name   text,
    page        integer,
    chunk_index integer,
    is_doc_info boolean,
    content     text,
    similarity  double precision
)
language sql stable
as $$
    -- まず chatbot_id で絞り込む（materialized にして、先に全ボットからベクトル検索されないようにする）
    with candidates as materialized (
        select c.chunk_id, c.pdf_id, c.page, c.chunk_index, c.is_doc_info, c.content,
               c.embedding_local <=> query_embedding as distance
        from public.bot_chunk c
        where c.chatbot_id = p_chatbot_id
          and c.embedding_local is not null
          and (p_pdf_id is null or c.pdf_id = p_pdf_id)
    )
    select c.chunk_id, c.pdf_id, p.file_name, c.page, c.chunk_index,
           c.is_doc_info, c.content,
           1 - c.distance as similarity
    from candidates c
    join public.bot_pdf p on p.pdf_id = c.pdf_id
    order by c.distance
    limit match_count;
$$;
create or replace function public.match_bot_chunks_openai(
    p_chatbot_id    uuid,
    query_embedding vector(1536),
    match_count     integer default 10,
    p_pdf_id        uuid default null
)
returns table (
    chunk_id    uuid,
    pdf_id      uuid,
    file_name   text,
    page        integer,
    chunk_index integer,
    is_doc_info boolean,
    content     text,
    similarity  double precision
)
language sql stable
as $$
    -- まず chatbot_id で絞り込む（materialized にして、先に全ボットからベクトル検索されないようにする）
    with candidates as materialized (
        select c.chunk_id, c.pdf_id, c.page, c.chunk_index, c.is_doc_info, c.content,
               c.embedding_openai <=> query_embedding as distance
        from public.bot_chunk c
        where c.chatbot_id = p_chatbot_id
          and c.embedding_openai is not null
          and (p_pdf_id is null or c.pdf_id = p_pdf_id)
    )
    select c.chunk_id, c.pdf_id, p.file_name, c.page, c.chunk_index,
           c.is_doc_info, c.content,
           1 - c.distance as similarity
    from candidates c
    join public.bot_pdf p on p.pdf_id = c.pdf_id
    order by c.distance
    limit match_count;
$$;

-- =========================================================
-- チャンクの入れ替え（service.py の ingest_pdf から rpc で呼ぶ）
-- 古いチャンクの削除と新しいチャンクの保存を、1つのトランザクションで行う。
-- ・保存の途中で失敗したら削除も取り消されるので、それまでのチャンクが残る
-- ・同じPDFの取り込みが同時に呼ばれたら、あとの呼び出しは先の呼び出しが終わるまで待つ
-- =========================================================
create or replace function public.replace_pdf_chunks(
    p_pdf_id uuid,
    p_rows   jsonb       -- 保存するチャンクの配列（bot_chunk の列名をキーにしたオブジェクト）
)
returns integer
language plpgsql
as $$
declare
    saved integer;
begin
    -- 同じPDFの入れ替えを1つずつ順番に行う（トランザクションが終わると自動で解除される）
    perform pg_advisory_xact_lock(hashtextextended(p_pdf_id::text, 0));

    delete from public.bot_chunk where pdf_id = p_pdf_id;

    insert into public.bot_chunk (
        chatbot_id, pdf_id, chunk_index, page, is_doc_info, content,
        embedding_local, embedding_openai, embedding_model
    )
    select (r ->> 'chatbot_id')::uuid,
           p_pdf_id,
           (r ->> 'chunk_index')::integer,
           (r ->> 'page')::integer,
           coalesce((r ->> 'is_doc_info')::boolean, false),
           r ->> 'content',
           (r ->> 'embedding_local')::vector,
           (r ->> 'embedding_openai')::vector,
           r ->> 'embedding_model'
    from jsonb_array_elements(p_rows) as r;

    get diagnostics saved = row_count;
    return saved;
end;
$$;

revoke execute on function public.replace_pdf_chunks(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.replace_pdf_chunks(uuid, jsonb) to service_role;