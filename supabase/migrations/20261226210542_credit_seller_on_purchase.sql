-- 購入時に、購入者からの支払いと同額を出品者の売上として記録する。
-- 購入処理は purchase_chatbots 内で完結させ、購入記録・支払い・売上入金・
-- カート削除のいずれかが失敗した場合は、すべてロールバックする。
-- 現時点では販売手数料を取らず、販売価格の全額を出品者へ入金する。

-- 種別名から type_id を一意に特定できるようにする。
alter table coin_transaction_type
  add constraint coin_transaction_type_type_name_key unique (type_name);

-- UNIQUE 制約を利用し、既に適用済みの環境でも重複して作成しない。
insert into coin_transaction_type (type_name)
values ('sale')
on conflict (type_name) do nothing;

-- p_expected_total (必須): 画面に表示した合計金額。確定時の合計と異なる場合は購入を中止する。
-- p_chatbot_ids: null ならカート内の購入対象商品、配列なら指定した商品を購入する。
-- 戻り値: {"purchases": [{purchase_id, chatbot_id, price}, ...], "total": 合計, "balance": 購入後の残高}
create or replace function purchase_chatbots(
  p_buyer_id varchar,
  p_expected_total integer,
  p_chatbot_ids uuid[] default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_ids uuid[];
  v_item record;
  v_total integer;
  v_balance integer;
  v_purchase_type_id smallint;
  v_sale_type_id smallint;
  v_purchase_id uuid;
  v_purchases jsonb := '[]'::jsonb;
begin
  -- 同じ購入者の購入処理を1つずつ順番に実行させるため、購入者の行をロックする。
  -- 売上入金時の外部キー検査が出品者の行に取る FOR KEY SHARE とは競合させない。
  perform 1 from users
  where user_id = p_buyer_id and is_withdrawn = false
  for no key update;
  if not found then
    raise exception 'USER_NOT_FOUND';
  end if;

  if p_chatbot_ids is null then
    select coalesce(array_agg(c.chatbot_id), '{}')
    into v_ids
    from cart c
    join chatbot b on b.chatbot_id = c.chatbot_id
    join users s on s.user_id = b.creator_id
    where c.user_id = p_buyer_id
      and b.is_listed = true
      and s.is_withdrawn = false;

    if cardinality(v_ids) = 0 then
      raise exception 'CART_EMPTY';
    end if;
  else
    -- 同じIDが複数含まれていても1回の購入として扱う。
    select coalesce(array_agg(distinct id), '{}') into v_ids from unnest(p_chatbot_ids) as id;

    if cardinality(v_ids) = 0 then
      raise exception 'PRODUCT_NOT_FOUND';
    end if;
  end if;

  -- 確認後に価格や出品状態が変わらないよう、商品を同じ順序で共有ロックする。
  perform 1 from chatbot
  where chatbot_id = any(v_ids)
  order by chatbot_id
  for share;

  -- 購入できない商品が1件でも含まれていれば、購入全体を中止する。
  for v_item in
    select requested_id, b.chatbot_id, b.creator_id, b.price
    from unnest(v_ids) as requested_id
    left join chatbot b on b.chatbot_id = requested_id
      and b.is_listed = true
      and exists (select 1 from users s where s.user_id = b.creator_id and s.is_withdrawn = false)
  loop
    if v_item.chatbot_id is null or v_item.price is null or v_item.price < 0 then
      raise exception 'PRODUCT_NOT_FOUND' using detail = v_item.requested_id::text;
    end if;
    if v_item.creator_id = p_buyer_id then
      raise exception 'OWN_PRODUCT' using detail = v_item.chatbot_id::text;
    end if;
    -- purchases.is_deleted は購入履歴を非表示にするためのフラグなので、購入済み判定には使わない。
    if exists (
      select 1 from purchases
      where buyer_id = p_buyer_id and chatbot_id = v_item.chatbot_id
    ) then
      raise exception 'ALREADY_PURCHASED' using detail = v_item.chatbot_id::text;
    end if;
  end loop;

  select coalesce(sum(price), 0)::integer into v_total
  from chatbot where chatbot_id = any(v_ids);

  if p_expected_total is distinct from v_total then
    raise exception 'TOTAL_MISMATCH';
  end if;

  v_balance := get_coin_balance(p_buyer_id);
  if v_balance < v_total then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;

  select type_id into v_purchase_type_id
  from coin_transaction_type
  where type_name = 'purchase';

  select type_id into v_sale_type_id
  from coin_transaction_type
  where type_name = 'sale';

  if v_purchase_type_id is null or v_sale_type_id is null then
    raise exception 'COIN_TYPE_NOT_FOUND';
  end if;

  for v_item in
    select chatbot_id, creator_id, price
    from chatbot
    where chatbot_id = any(v_ids)
    order by chatbot_id
  loop
    insert into purchases (chatbot_id, buyer_id, payment_method)
    values (v_item.chatbot_id, p_buyer_id, 'coin')
    returning purchase_id into v_purchase_id;

    -- 購入者の支払い。
    insert into coin_transaction (user_id, amount, type_id, related_id)
    values (p_buyer_id, -v_item.price, v_purchase_type_id, v_purchase_id);

    -- 出品者の売上。購入と同じ purchase_id を関連IDとして記録する。
    insert into coin_transaction (user_id, amount, type_id, related_id)
    values (v_item.creator_id, v_item.price, v_sale_type_id, v_purchase_id);

    v_purchases := v_purchases || jsonb_build_object(
      'purchase_id', v_purchase_id,
      'chatbot_id', v_item.chatbot_id,
      'price', v_item.price
    );
  end loop;

  delete from cart where user_id = p_buyer_id and chatbot_id = any(v_ids);

  return jsonb_build_object(
    'purchases', v_purchases,
    'total', v_total,
    'balance', v_balance - v_total
  );
end;
$$;

revoke execute on function purchase_chatbots(varchar, integer, uuid[]) from public, anon, authenticated;
grant execute on function purchase_chatbots(varchar, integer, uuid[]) to service_role;
