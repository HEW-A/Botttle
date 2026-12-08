from unittest.mock import MagicMock, call, patch

import pytest
from postgrest.exceptions import APIError

from app import create_app

CHATBOT_ID = "59e511a0-efcf-4aa8-98cf-d6fa5786e52b"
USER = {"user_id": "buyer01", "username": "buyer"}

RPC_RESULT = {
    "purchases": [{"purchase_id": "p-1", "chatbot_id": CHATBOT_ID, "price": 1000}],
    "total": 1000,
    "balance": 500,
}

# routes.py の CHATBOT_COLUMNS などとは、意図して重複させている。
# 列名や外部キー名のタイポを検知するため、期待値はテスト側に直接書く。
EXPECTED_CHATBOT_COLUMNS = (
    "chatbot!purchases_chatbot_id_fkey("
    "chatbot_id, bot_name, price, description, thumbnail_url, category_id, "
    "users!chatbot_creator_id_fkey(username), "
    "category(category_name))"
)
EXPECTED_HISTORY_COLUMNS = (
    "purchase_id, purchsed_at, payment_method, rating, comment, update_at, "
    + EXPECTED_CHATBOT_COLUMNS
)
EXPECTED_BOTS_COLUMNS = "purchsed_at, " + EXPECTED_CHATBOT_COLUMNS
EXPECTED_ORDER = [call("purchsed_at", desc=True), call("purchase_id", desc=True)]


@pytest.fixture
def client():
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def _db_result(data):
    result = MagicMock()
    result.data = data
    return result


def _login(module, user=USER):
    return patch(f"{module}.routes.get_current_user", return_value=user)


def _rpc_error(message, details=None):
    return APIError({"message": message, "code": "P0001", "hint": None, "details": details})


# ============================================================
# ログイン必須
# ============================================================


@pytest.mark.parametrize(
    "module, method, path",
    [
        ("purchases", "post", "/api/purchases/cart"),
        ("purchases", "post", "/api/purchases"),
        ("purchases", "get", "/api/purchases"),
        ("purchases", "get", "/api/purchases/bots"),
        ("coins", "get", "/api/coins/balance"),
    ],
)
def test_returns_401_when_not_logged_in(client, module, method, path):
    with _login(module, None), patch(f"{module}.routes.supabase") as db:
        response = getattr(client, method)(
            path, json={"chatbot_id": CHATBOT_ID, "expected_total": 1000}
        )

        db.rpc.assert_not_called()
        db.table.assert_not_called()

    assert response.status_code == 401
    assert response.get_json()["error"] == "ログインが必要です"


# ============================================================
# POST /api/purchases/cart
# ============================================================


def test_purchase_cart_calls_rpc_with_cart_mode(client):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        db.rpc.return_value.execute.return_value = _db_result(RPC_RESULT)

        response = client.post("/api/purchases/cart", json={"expected_total": 1000})

        db.rpc.assert_called_once_with(
            "purchase_chatbots",
            {"p_buyer_id": "buyer01", "p_chatbot_ids": None, "p_expected_total": 1000},
        )

    assert response.status_code == 201
    assert response.get_json() == RPC_RESULT


INVALID_TOTAL_BODIES = [
    None,
    {},
    {"expected_total": None},
    {"expected_total": -1},
    {"expected_total": 1.5},
    {"expected_total": "1000"},
    {"expected_total": True},
]


@pytest.mark.parametrize("body", INVALID_TOTAL_BODIES)
def test_purchase_cart_requires_valid_expected_total(client, body):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        response = client.post("/api/purchases/cart", json=body)

        db.rpc.assert_not_called()

    assert response.status_code == 400
    assert "expected_total" in response.get_json()["error"]


@pytest.mark.parametrize("body", INVALID_TOTAL_BODIES[1:])
def test_purchase_product_requires_valid_expected_total(client, body):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        response = client.post("/api/purchases", json={"chatbot_id": CHATBOT_ID, **body})

        db.rpc.assert_not_called()

    assert response.status_code == 400
    assert "expected_total" in response.get_json()["error"]


# ============================================================
# POST /api/purchases
# ============================================================


def test_purchase_product_normalizes_id(client):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        db.rpc.return_value.execute.return_value = _db_result(RPC_RESULT)

        response = client.post(
            "/api/purchases",
            json={"chatbot_id": CHATBOT_ID.replace("-", "").upper(), "expected_total": 1000},
        )

        db.rpc.assert_called_once_with(
            "purchase_chatbots",
            {"p_buyer_id": "buyer01", "p_chatbot_ids": [CHATBOT_ID], "p_expected_total": 1000},
        )

    assert response.status_code == 201
    assert response.get_json() == RPC_RESULT


@pytest.mark.parametrize("body", [{}, {"chatbot_id": "abc"}, {"chatbot_id": 123}, []])
def test_purchase_product_rejects_invalid_id(client, body):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        response = client.post(
            "/api/purchases", json={**body, "expected_total": 1000} if isinstance(body, dict) else body
        )

        db.rpc.assert_not_called()

    assert response.status_code == 400
    assert response.get_json()["error"] == "無効なchatbot_idです"


# ============================================================
# DB関数のエラー → HTTPステータス
# ============================================================


@pytest.mark.parametrize(
    "code, status",
    [
        ("USER_NOT_FOUND", 401),
        ("CART_EMPTY", 400),
        ("PRODUCT_NOT_FOUND", 404),
        ("OWN_PRODUCT", 400),
        ("ALREADY_PURCHASED", 409),
        ("TOTAL_MISMATCH", 409),
        ("INSUFFICIENT_BALANCE", 400),
    ],
)
def test_maps_rpc_errors(client, code, status):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        db.rpc.return_value.execute.side_effect = _rpc_error(code)

        response = client.post(
            "/api/purchases", json={"chatbot_id": CHATBOT_ID, "expected_total": 1000}
        )

    assert response.status_code == status
    assert "error" in response.get_json()
    assert "chatbot_id" not in response.get_json()


@pytest.mark.parametrize(
    "code, status",
    [("PRODUCT_NOT_FOUND", 404), ("OWN_PRODUCT", 400), ("ALREADY_PURCHASED", 409)],
)
def test_product_errors_include_chatbot_id(client, code, status):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        db.rpc.return_value.execute.side_effect = _rpc_error(code, CHATBOT_ID)

        response = client.post("/api/purchases/cart", json={"expected_total": 1000})

    assert response.status_code == status
    assert response.get_json()["chatbot_id"] == CHATBOT_ID


def test_unknown_rpc_error_returns_500(client):
    with _login("purchases"), patch("purchases.routes.supabase") as db:
        db.rpc.return_value.execute.side_effect = _rpc_error("COIN_TYPE_NOT_FOUND")

        response = client.post("/api/purchases/cart", json={"expected_total": 1000})

    assert response.status_code == 500


# ============================================================
# GET /api/coins/balance
# ============================================================


def test_get_balance(client):
    with _login("coins"), patch("coins.routes.supabase") as db:
        db.rpc.return_value.execute.return_value = _db_result(1500)

        response = client.get("/api/coins/balance")

        db.rpc.assert_called_once_with("get_coin_balance", {"p_user_id": "buyer01"})

    assert response.status_code == 200
    assert response.get_json() == {"balance": 1500}


# ============================================================
# GET /api/purchases, GET /api/purchases/bots の共通部品
# ============================================================


def _chain(rows):
    """select / eq / in_ / limit / order / range を何回呼んでも同じモックを返すクエリ"""
    query = MagicMock()
    for name in ("select", "eq", "in_", "limit", "order", "range"):
        getattr(query, name).return_value = query
    query.execute.return_value = _db_result(rows)
    return query


def _chatbot(**overrides):
    chatbot = {
        "chatbot_id": CHATBOT_ID,
        "bot_name": "テストボット",
        "price": 1000,
        "description": "説明文",
        "thumbnail_url": None,
        "category_id": 3,
        "users": {"username": "taro"},
        "category": {"category_name": "学習・教育型"},
    }
    chatbot.update(overrides)
    return chatbot


def _purchase_row(**overrides):
    row = {
        "purchase_id": "p-1",
        "purchsed_at": "2026-11-20T06:00:00+00:00",
        "payment_method": "coin",
        "rating": None,
        "comment": None,
        "update_at": "2026-11-20T06:00:00+00:00",
        "chatbot": _chatbot(),
    }
    row.update(overrides)
    return row


def _get(client, url, rows=(), user=USER, type_rows=({"type_id": 7},), coin_rows=()):
    """
    ログイン済みで supabase をモックにしてGETし、(レスポンス, 購入のクエリ, db) を返す。
    支払った金額の問い合わせ用のクエリは db.queries["coin_transaction_type" / "coin_transaction"] に入る。
    """
    queries = {
        "purchases": _chain(list(rows)),
        "coin_transaction_type": _chain(list(type_rows)),
        "coin_transaction": _chain(list(coin_rows)),
    }
    with _login("purchases", user), patch("purchases.routes.supabase") as db:
        db.table.side_effect = lambda name: queries[name]
        response = client.get(url)
    db.queries = queries
    return response, queries["purchases"], db


PRODUCT_FIELDS = {
    "chatbot_id": CHATBOT_ID,
    "bot_name": "テストボット",
    "price": 1000,
    "description": "説明文",
    "thumbnail_url": None,
    "category_id": 3,
    "username": "taro",
    "category_name": "学習・教育型",
}

INVALID_PAGING = ["limit=0", "limit=101", "limit=abc", "offset=-1", "offset=abc"]


# ============================================================
# GET /api/purchases (購入履歴)
# ============================================================


def test_list_purchases_returns_history_items(client):
    reviewed = _purchase_row(
        purchase_id="p-2",
        purchsed_at="2026-11-21T06:00:00+00:00",
        rating=5,
        comment="とても便利",
        update_at="2026-11-22T01:00:00+00:00",
    )
    coin_rows = [
        {"related_id": "p-2", "amount": -1000},
        {"related_id": "p-1", "amount": -1000},
    ]
    response, query, db = _get(client, "/api/purchases", [reviewed, _purchase_row()], coin_rows=coin_rows)

    assert [c.args[0] for c in db.table.call_args_list] == [
        "purchases",
        "coin_transaction_type",
        "coin_transaction",
    ]
    query.select.assert_called_once_with(EXPECTED_HISTORY_COLUMNS)
    # 自分の購入だけを、履歴から非表示にしていないものに絞る。出品中かどうかでは絞らない
    assert query.eq.call_args_list == [call("buyer_id", "buyer01"), call("is_deleted", False)]
    assert query.order.call_args_list == EXPECTED_ORDER
    query.range.assert_called_once_with(0, 19)

    assert response.status_code == 200
    assert response.get_json() == [
        {
            "purchase_id": "p-2",
            "purchsed_at": "2026-11-21T06:00:00+00:00",
            "payment_method": "coin",
            "review": {
                "rating": 5,
                "comment": "とても便利",
                "reviewed_at": "2026-11-22T01:00:00+00:00",
            },
            **PRODUCT_FIELDS,
        },
        {
            "purchase_id": "p-1",
            "purchsed_at": "2026-11-20T06:00:00+00:00",
            "payment_method": "coin",
            "review": None,
            **PRODUCT_FIELDS,
        },
    ]


def test_list_purchases_returns_empty_list_when_no_purchase(client):
    response, _, db = _get(client, "/api/purchases")

    assert response.status_code == 200
    assert response.get_json() == []
    # 購入がなければ、支払った金額の問い合わせはしない
    db.table.assert_called_once_with("purchases")


def test_list_purchases_uses_logged_in_user_only(client):
    other = {"user_id": "buyer02", "username": "other"}
    _, query, db = _get(
        client,
        "/api/purchases?buyer_id=buyer01",
        [_purchase_row()],
        user=other,
    )

    # クエリパラメータの buyer_id は使わず、ログイン中のユーザーで絞る
    assert query.eq.call_args_list[0] == call("buyer_id", "buyer02")
    assert db.queries["coin_transaction"].eq.call_args_list[0] == call("user_id", "buyer02")


def test_list_purchases_keeps_review_with_comment_none(client):
    row = _purchase_row(rating=4, comment=None, update_at="2026-11-22T01:00:00+00:00")
    response, _, _ = _get(client, "/api/purchases", [row])

    assert response.get_json()[0]["review"] == {
        "rating": 4,
        "comment": None,
        "reviewed_at": "2026-11-22T01:00:00+00:00",
    }


def test_list_purchases_returns_seller_name_as_is(client):
    # 出品者が退会していても、DBに入っている名前をそのまま返す
    row = _purchase_row(chatbot=_chatbot(users={"username": "退会したユーザー"}))
    response, _, _ = _get(client, "/api/purchases", [row])

    assert response.get_json()[0]["username"] == "退会したユーザー"


def test_list_purchases_handles_missing_user_and_category(client):
    row = _purchase_row(chatbot=_chatbot(users=None, category=None, category_id=None))
    response, _, _ = _get(client, "/api/purchases", [row])

    body = response.get_json()[0]
    assert response.status_code == 200
    assert body["username"] is None
    assert body["category_id"] is None
    assert body["category_name"] is None


def test_list_purchases_passes_limit_and_offset_to_range(client):
    response, query, _ = _get(client, "/api/purchases?limit=5&offset=10")

    query.range.assert_called_once_with(10, 14)
    assert response.status_code == 200


@pytest.mark.parametrize("query_string", INVALID_PAGING)
def test_list_purchases_returns_400_for_invalid_paging(client, query_string):
    response, _, db = _get(client, f"/api/purchases?{query_string}")

    db.table.assert_not_called()
    assert response.status_code == 400
    assert "limit" in response.get_json()["error"]


# ============================================================
# GET /api/purchases: 金額は、購入のとき実際に支払った金額
# ============================================================


def test_list_purchases_returns_paid_amount_instead_of_current_price(client):
    # 購入後に出品者が価格を変えて、現在の価格は1000円。購入のときは800円で買った
    rows = [_purchase_row(purchase_id="p-1", chatbot=_chatbot(price=1000))]
    coin_rows = [{"related_id": "p-1", "amount": -800}]
    response, _, db = _get(client, "/api/purchases", rows, coin_rows=coin_rows)

    assert response.get_json()[0]["price"] == 800

    type_query = db.queries["coin_transaction_type"]
    type_query.select.assert_called_once_with("type_id")
    type_query.eq.assert_called_once_with("type_name", "purchase")
    type_query.limit.assert_called_once_with(1)

    coin_query = db.queries["coin_transaction"]
    coin_query.select.assert_called_once_with("related_id, amount")
    # 購入者本人の、購入の種類の記録だけを、この画面の購入のIDで引く
    assert coin_query.eq.call_args_list == [call("user_id", "buyer01"), call("type_id", 7)]
    coin_query.in_.assert_called_once_with("related_id", ["p-1"])


def test_list_purchases_matches_paid_amount_by_purchase(client):
    # カート購入のように、同じ日時の購入が複数あっても、購入ごとの金額を対応させる
    rows = [
        _purchase_row(purchase_id="p-2", chatbot=_chatbot(price=500)),
        _purchase_row(purchase_id="p-1", chatbot=_chatbot(price=500)),
    ]
    coin_rows = [
        {"related_id": "p-1", "amount": -300},
        {"related_id": "p-2", "amount": -450},
    ]
    response, _, db = _get(client, "/api/purchases", rows, coin_rows=coin_rows)

    assert [item["price"] for item in response.get_json()] == [450, 300]
    db.queries["coin_transaction"].in_.assert_called_once_with("related_id", ["p-2", "p-1"])


def test_list_purchases_price_is_null_without_coin_record(client):
    # コインの記録がない購入は、現在の価格で代用せず null にする
    response, _, _ = _get(client, "/api/purchases", [_purchase_row()], coin_rows=[])

    assert response.status_code == 200
    assert response.get_json()[0]["price"] is None


def test_list_purchases_price_is_null_without_purchase_type(client):
    response, _, db = _get(client, "/api/purchases", [_purchase_row()], type_rows=[])

    assert response.status_code == 200
    assert response.get_json()[0]["price"] is None
    # 購入の種類が見つからなければ、コインの記録は引かない
    db.queries["coin_transaction"].execute.assert_not_called()


# ============================================================
# GET /api/purchases/bots (購入済みチャットボット一覧)
# ============================================================


def test_list_purchased_bots_returns_products_with_purchase_date(client):
    rows = [
        _purchase_row(purchsed_at="2026-11-21T06:00:00+00:00", chatbot=_chatbot()),
        _purchase_row(
            purchsed_at="2026-11-20T06:00:00+00:00",
            chatbot=_chatbot(
                chatbot_id="00000000-0000-0000-0000-000000000001", bot_name="別のボット"
            ),
        ),
    ]
    response, query, db = _get(client, "/api/purchases/bots", rows)

    # 商品の一覧なので、支払った金額の問い合わせはしない(price は現在の商品の価格)
    db.table.assert_called_once_with("purchases")
    query.select.assert_called_once_with(EXPECTED_BOTS_COLUMNS)
    # is_deleted では絞らない(履歴から非表示にした購入のBotも、購入済みとして返す)
    assert query.eq.call_args_list == [call("buyer_id", "buyer01")]
    assert query.order.call_args_list == EXPECTED_ORDER
    query.range.assert_called_once_with(0, 19)

    assert response.status_code == 200
    assert response.get_json() == [
        {"purchsed_at": "2026-11-21T06:00:00+00:00", **PRODUCT_FIELDS},
        {
            "purchsed_at": "2026-11-20T06:00:00+00:00",
            **PRODUCT_FIELDS,
            "chatbot_id": "00000000-0000-0000-0000-000000000001",
            "bot_name": "別のボット",
        },
    ]


def test_list_purchased_bots_does_not_include_review_or_payment_method(client):
    row = _purchase_row(rating=5, comment="良い")
    response, _, _ = _get(client, "/api/purchases/bots", [row])

    body = response.get_json()[0]
    assert "review" not in body
    assert "payment_method" not in body
    assert "purchase_id" not in body


def test_list_purchased_bots_uses_logged_in_user_only(client):
    other = {"user_id": "buyer02", "username": "other"}
    _, query, _ = _get(client, "/api/purchases/bots?buyer_id=buyer01", user=other)

    assert query.eq.call_args_list == [call("buyer_id", "buyer02")]


def test_list_purchased_bots_returns_seller_name_as_is(client):
    row = _purchase_row(chatbot=_chatbot(users={"username": "退会したユーザー"}))
    response, _, _ = _get(client, "/api/purchases/bots", [row])

    assert response.get_json()[0]["username"] == "退会したユーザー"


def test_list_purchased_bots_passes_limit_and_offset_to_range(client):
    response, query, _ = _get(client, "/api/purchases/bots?limit=5&offset=10")

    query.range.assert_called_once_with(10, 14)
    assert response.status_code == 200
    assert response.get_json() == []


@pytest.mark.parametrize("query_string", INVALID_PAGING)
def test_list_purchased_bots_returns_400_for_invalid_paging(client, query_string):
    response, _, db = _get(client, f"/api/purchases/bots?{query_string}")

    db.table.assert_not_called()
    assert response.status_code == 400
    assert "limit" in response.get_json()["error"]