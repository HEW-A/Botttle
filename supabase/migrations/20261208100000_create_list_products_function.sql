-- 商品一覧・検索用の関数 list_products を追加し、search_products を置き換える。
--
-- 検索画面で、新着以外の並び替え(注目度・売れ筋・評価・レビュー数・価格)と、価格での絞り込みを
-- できるようにする(Issue #122)。購入数やレビュー数で並べるには集計が必要で、PostgREST の
-- 集計関数は Supabase の初期設定では無効なため、一覧・検索をこの関数1つにまとめる。
--
-- ■ 絞り込み
--   出品中で、出品者が退会していない商品だけを返す(商品詳細 API と同じ条件)。
--   p_terms     : 検索語(API で空白区切りにしたもの)。空配列か null ならキーワードで絞り込まない。
--                 どれか1語でも bot_name か description に含まれていればヒットする(OR)。
--                 部分一致で、英字の大文字・小文字は区別しない。strpos を使うので % や _ もそのまま扱う。
--   p_category_id : null なら全カテゴリ
--   p_min_price / p_max_price : null なら制限なし。どちらかを指定すると、価格未設定の商品は除く
--
-- ■ 並び順(p_sort)。どれも最後は新しい順(create_at, chatbot_id)で決める
--   new        : 新しい順
--   relevance  : bot_name が入力全体(p_query)と完全一致 → bot_name に含まれる語の数
--                → bot_name か description に含まれる語の数(旧 search_products と同じ)
--   popular    : 注目度 = 購入数 + ★4以上のレビュー数(ランキング画面の「人気」と同じ式)
--   purchases  : 購入数の多い順
--   rating     : レビュー3件以上の商品を先にして、★平均の高い順 → レビュー数の多い順
--                (★5が1件だけの商品が一番上に来ないようにする)
--   reviews    : レビュー数の多い順
--   price_asc  : 価格の安い順(価格未設定は最後)
--   price_desc : 価格の高い順(価格未設定は最後)
--
-- ■ 集計の数え方
--   purchase_count : 購入された回数。purchases.is_deleted は購入履歴の非表示用なので数に含める
--   review_count / rating_avg : 商品のレビュー一覧(get_product_reviews)と同じく、
--                               退会したユーザーのレビューは数えない。rating_avg はレビューが無ければ null

drop function if exists search_products(text, text[], smallint, integer, integer);

create or replace function list_products(
  p_query text,
  p_terms text[],
  p_category_id smallint,
  p_min_price integer,
  p_max_price integer,
  p_sort text,
  p_limit integer,
  p_offset integer
)
returns table (
  chatbot_id uuid,
  bot_name varchar,
  price integer,
  description text,
  thumbnail_url text,
  category_id smallint,
  username varchar,
  category_name text,
  purchase_count bigint,
  review_count bigint,
  rating_avg numeric
)
language sql
stable
set search_path = public
as $$
  with stats as (
    select
      p.chatbot_id,
      count(*) as purchase_count,
      count(*) filter (where p.rating is not null and not b.is_withdrawn) as review_count,
      round(avg(p.rating) filter (where not b.is_withdrawn), 1) as rating_avg,
      count(*) filter (where p.rating >= 4 and not b.is_withdrawn) as high_rating_count
    from purchases p
    join users b on b.user_id = p.buyer_id
    group by p.chatbot_id
  )
  select
    c.chatbot_id,
    c.bot_name,
    c.price,
    c.description,
    c.thumbnail_url,
    c.category_id,
    u.username,
    cat.category_name,
    coalesce(s.purchase_count, 0) as purchase_count,
    coalesce(s.review_count, 0) as review_count,
    s.rating_avg
  from chatbot c
  join users u on u.user_id = c.creator_id
  left join category cat on cat.category_id = c.category_id
  left join stats s on s.chatbot_id = c.chatbot_id
  cross join lateral (
    select
      count(*) filter (
        where strpos(lower(c.bot_name), lower(t)) > 0
      ) as name_hits,
      count(*) filter (
        where strpos(lower(c.bot_name), lower(t)) > 0
           or strpos(lower(coalesce(c.description, '')), lower(t)) > 0
      ) as matched
    from unnest(coalesce(p_terms, '{}')) as t
  ) m
  where c.is_listed
    and not u.is_withdrawn
    and (cardinality(coalesce(p_terms, '{}')) = 0 or m.matched > 0)
    and (p_category_id is null or c.category_id = p_category_id)
    and (p_min_price is null or c.price >= p_min_price)
    and (p_max_price is null or c.price <= p_max_price)
  order by
    -- relevance
    case when p_sort = 'relevance' then (lower(c.bot_name) = lower(p_query)) end desc nulls last,
    case when p_sort = 'relevance' then m.name_hits end desc,
    case when p_sort = 'relevance' then m.matched end desc,
    -- popular / purchases
    case when p_sort = 'popular'
      then coalesce(s.purchase_count, 0) + coalesce(s.high_rating_count, 0) end desc,
    case when p_sort = 'purchases' then coalesce(s.purchase_count, 0) end desc,
    -- rating / reviews
    case when p_sort = 'rating' then coalesce(s.review_count, 0) >= 3 end desc,
    case when p_sort = 'rating' then s.rating_avg end desc nulls last,
    case when p_sort in ('rating', 'reviews') then coalesce(s.review_count, 0) end desc,
    -- price
    case when p_sort = 'price_asc' then c.price end asc nulls last,
    case when p_sort = 'price_desc' then c.price end desc nulls last,
    -- new(ほかの並び順で同じ順位になったときも、新しい順にする)
    c.create_at desc,
    c.chatbot_id desc
  limit p_limit
  offset p_offset;
$$;

-- anon / authenticated キーで直接呼ばれると、API 側の limit の上限チェックを通らないため、
-- service_role(バックエンド)だけが実行できるようにする。
revoke execute on function list_products(text, text[], smallint, integer, integer, text, integer, integer) from public, anon, authenticated;
grant execute on function list_products(text, text[], smallint, integer, integer, text, integer, integer) to service_role;
