from unittest.mock import MagicMock, call, patch
from urllib.parse import quote

import pytest

from app import create_app

CHATBOT_ID = "59e511a0-efcf-4aa8-98cf-d6fa5786e52b"

# routes.py の PRODUCT_COLUMNS とは、意図して重複させている。
# 列名や外部キー名のタイポを検知するため、期待値はテスト側に直接書く。
EXPECTED_COLUMNS = (
    "chatbot_id, bot_name, price, description, thumbnail_url, category_id, "
    "users!chatbot_creator_id_fkey!inner(username), "
    "category(category_name)"
)
BASE_FILTERS = [call("is_listed", True), call("users.is_withdrawn", False)]
CATEGORY_ID_ERROR = "category_id は1〜32767の整数で指定してください"


@pytest.fixture
def client():
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def _db_result(rows):
    result = MagicMock()
    result.data = rows
    return result


def _chain(rows):
    """select / eq / or_ / order / range を何回呼んでも同じモックを返すクエリ"""
    query = MagicMock()
    for name in ("select", "eq", "or_", "order", "range"):
        getattr(query, name).return_value = query
    query.execute.return_value = _db_result(rows)
    return query


def _db_row(**overrides):
    row = {
        "chatbot_id": CHATBOT_ID,
        "bot_name": "テストボット",
        "price": 1000,
        "description": "説明文",
        "thumbnail_url": None,
        "category_id": 3,
        "users": {"username": "taro"},
        "category": {"category_name": "学習・教育型"},
    }
    row.update(overrides)
    return row



def _get(client, url, rows=(), purchase_count=0):
    """supabase をモックにしてGETし、(レスポンス, 商品クエリ, db) を返す"""
    with patch("products.routes.supabase") as db:
        # 商品情報を取得するためのモック
        product_query = _chain(list(rows))

        # 購入数を取得するためのモック
        purchase_query = _chain([])
        purchase_result = _db_result([])
        purchase_result.count = purchase_count
        purchase_query.execute.return_value = purchase_result

        # 1回目のtable()は商品、2回目は購入履歴
        db.table.side_effect = [product_query, purchase_query]

        response = client.get(url)

    return response, product_query, db


# ============================================================
# 一覧・検索(どちらも list_products 関数を呼ぶ)
# ============================================================


def _rpc_row(**overrides):
    row = {
        "chatbot_id": CHATBOT_ID,
        "bot_name": "プログラミング先生",
        "price": 500,
        "description": "やさしく教えます",
        "thumbnail_url": None,
        "category_id": 3,
        "username": "taro",
        "category_name": "学習・教育型",
        "purchase_count": 12,
        "review_count": 4,
        "rating_avg": 4.3,
    }
    row.update(overrides)
    return row


def _list(client, url=None, rows=(), **kwargs):
    """list_products をモックにしてGETし、(レスポンス, rpc に渡した引数 or None, db) を返す"""
    with patch("products.routes.supabase") as db:
        db.rpc.return_value.execute.return_value = _db_result(list(rows))
        response = client.get(url or "/api/products", **kwargs)
    args = db.rpc.call_args.args[1] if db.rpc.called else None
    return response, args, db


DEFAULT_ARGS = {
    "p_query": "",
    "p_terms": [],
    "p_category_id": None,
    "p_min_price": None,
    "p_max_price": None,
    "p_sort": "new",
    "p_limit": 20,
    "p_offset": 0,
}


def test_list_products_calls_rpc_and_returns_flat_items(client):
    response, _, db = _list(client, rows=[_rpc_row(auth_email="secret@example.com")])

    db.rpc.assert_called_once_with("list_products", DEFAULT_ARGS)
    db.table.assert_not_called()

    assert response.status_code == 200
    assert response.get_json() == [
        {
            "chatbot_id": CHATBOT_ID,
            "bot_name": "プログラミング先生",
            "price": 500,
            "description": "やさしく教えます",
            "thumbnail_url": None,
            "category_id": 3,
            "username": "taro",
            "category_name": "学習・教育型",
            "purchase_count": 12,
            "review_count": 4,
            "rating_avg": 4.3,
        }
    ]


def test_list_products_returns_null_rating_when_no_reviews(client):
    row = _rpc_row(review_count=0, rating_avg=None, username=None, category_id=None, category_name=None)
    response, _, _ = _list(client, rows=[row])

    body = response.get_json()[0]
    assert body["rating_avg"] is None
    assert body["review_count"] == 0
    assert body["username"] is None
    assert body["category_name"] is None


def test_list_products_passes_limit_and_offset(client):
    response, args, _ = _list(client, "/api/products?limit=5&offset=10")

    assert args["p_limit"] == 5
    assert args["p_offset"] == 10
    assert response.status_code == 200
    assert response.get_json() == []


@pytest.mark.parametrize("query_string", ["limit=0", "limit=101", "limit=abc", "offset=-1", "offset=abc"])
def test_list_products_returns_400_for_invalid_paging(client, query_string):
    response, _, db = _list(client, f"/api/products?{query_string}")

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert "limit" in response.get_json()["error"]


# ============================================================
# 一覧: カテゴリの絞り込み
# ============================================================


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("3", 3),
        ("1", 1),
        ("32767", 32767),
        ("03", 3),
        # 先頭の半角スペース1個だけは無視する
        ("%201", 1),
        ("%2003", 3),
    ],
)
def test_list_products_filters_by_category(client, raw, expected):
    response, args, _ = _list(client, f"/api/products?category_id={raw}")

    assert args["p_category_id"] == expected
    assert response.status_code == 200


@pytest.mark.parametrize("raw", ["", "%20", "%20%20%20"])
def test_list_products_skips_category_filter_for_empty_value(client, raw):
    # 空・半角スペースだけ(何個でも)は「指定なし」として扱う
    response, args, _ = _list(client, f"/api/products?category_id={raw}")

    assert args["p_category_id"] is None
    assert response.status_code == 200


@pytest.mark.parametrize(
    "raw",
    [
        "abc",
        "1.5",
        "0",
        "-1",
        "32768",
        "99999",
        "%2B1",  # 符号つき(URLの + は空白になるため %2B で送る)
        "１",  # 全角数字
        "1%20",  # 後ろに空白
        "%201%20",  # 前後に空白
        "%20%201",  # 先頭に空白が2個以上
        "%E3%80%801",  # 先頭に全角スペース
        "%E3%80%80",  # 全角スペースだけ
    ],
)
def test_list_products_returns_400_for_invalid_category(client, raw):
    response, _, db = _list(client, f"/api/products?category_id={raw}")

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"] == CATEGORY_ID_ERROR


# ============================================================
# 一覧: 価格の絞り込み
# ============================================================


@pytest.mark.parametrize(
    "query_string, expected_min, expected_max",
    [
        ("min_price=100", 100, None),
        ("max_price=500", None, 500),
        ("min_price=100&max_price=500", 100, 500),
        ("min_price=0&max_price=0", 0, 0),
        ("min_price=300&max_price=300", 300, 300),
        ("min_price=0100", 100, None),
        ("max_price=2147483647", None, 2147483647),
        # 空は指定なし
        ("min_price=&max_price=", None, None),
    ],
)
def test_list_products_filters_by_price(client, query_string, expected_min, expected_max):
    response, args, _ = _list(client, f"/api/products?{query_string}")

    assert args["p_min_price"] == expected_min
    assert args["p_max_price"] == expected_max
    assert response.status_code == 200


@pytest.mark.parametrize(
    "query_string",
    [
        "min_price=abc",
        "min_price=-1",
        "min_price=1.5",
        "min_price=%2B1",
        "min_price=%201",
        "min_price=１００",
        "max_price=2147483648",
        "max_price=1%20",
    ],
)
def test_list_products_returns_400_for_invalid_price(client, query_string):
    response, _, db = _list(client, f"/api/products?{query_string}")

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"] == "min_price・max_price は0〜2147483647の整数で指定してください"


def test_list_products_returns_400_when_min_price_exceeds_max_price(client):
    response, _, db = _list(client, "/api/products?min_price=501&max_price=500")

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"] == "min_price は max_price 以下で指定してください"


# ============================================================
# 一覧: 並び替え
# ============================================================


@pytest.mark.parametrize(
    "sort",
    ["new", "relevance", "popular", "purchases", "rating", "reviews", "price_asc", "price_desc"],
)
def test_list_products_passes_sort(client, sort):
    response, args, _ = _list(client, f"/api/products?sort={sort}")

    assert args["p_sort"] == sort
    assert response.status_code == 200


def test_list_products_defaults_to_new_without_keyword(client):
    _, args, _ = _list(client, "/api/products?sort=")

    assert args["p_sort"] == "new"


def test_list_products_defaults_to_relevance_with_keyword(client):
    _, args, _ = _list(client, "/api/products?q=bot")

    assert args["p_sort"] == "relevance"


def test_list_products_keeps_sort_with_keyword(client):
    _, args, _ = _list(client, "/api/products?q=bot&sort=price_asc")

    assert args["p_sort"] == "price_asc"


@pytest.mark.parametrize("sort", ["abc", "NEW", "price", "%20new"])
def test_list_products_returns_400_for_invalid_sort(client, sort):
    response, _, db = _list(client, f"/api/products?sort={sort}")

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"].startswith("sort は new, relevance,")


def test_list_products_combines_all_conditions(client):
    _, args, _ = _list(
        client,
        "/api/products",
        query_string={
            "q": "bot",
            "category_id": "2",
            "min_price": "100",
            "max_price": "900",
            "sort": "rating",
            "limit": "5",
            "offset": "5",
        },
    )

    assert args == {
        "p_query": "bot",
        "p_terms": ["bot"],
        "p_category_id": 2,
        "p_min_price": 100,
        "p_max_price": 900,
        "p_sort": "rating",
        "p_limit": 5,
        "p_offset": 5,
    }


# ============================================================
# 一覧: キーワード検索(q)
# ============================================================


def test_search_splits_terms_by_half_and_full_width_spaces(client):
    response, args, _ = _list(client, query_string={"q": "  プログラミング　簡単  Python "})

    assert args["p_query"] == "プログラミング　簡単  Python"
    assert args["p_terms"] == ["プログラミング", "簡単", "Python"]
    assert response.status_code == 200
    assert response.get_json() == []


def test_search_removes_duplicate_terms_ignoring_case(client):
    _, args, _ = _list(client, query_string={"q": "Python python 入門 PYTHON"})

    assert args["p_terms"] == ["Python", "入門"]


def test_search_passes_special_characters_as_is(client):
    _, args, _ = _list(client, query_string={"q": "100% a_b (x,y)"})

    assert args["p_terms"] == ["100%", "a_b", "(x,y)"]


@pytest.mark.parametrize("q", ["", "   ", "　"])
def test_search_with_blank_query_returns_normal_list(client, q):
    response, args, _ = _list(client, f"/api/products?q={quote(q)}", [_rpc_row()])

    assert args == DEFAULT_ARGS
    assert response.status_code == 200
    assert len(response.get_json()) == 1


def test_search_returns_400_for_too_long_query(client):
    response, _, db = _list(client, query_string={"q": "あ" * 101})

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"] == "検索キーワードは100文字以内で指定してください"


def test_search_accepts_query_of_max_length(client):
    response, _, _ = _list(client, query_string={"q": "あ" * 100})

    assert response.status_code == 200


def test_search_returns_400_for_too_many_terms(client):
    q = " ".join(f"w{i}" for i in range(11))
    response, _, db = _list(client, query_string={"q": q})

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"] == "検索キーワードは10語以内で指定してください"


def test_search_checks_paging_before_query(client):
    response, _, db = _list(client, "/api/products?q=bot&limit=0")

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert "limit" in response.get_json()["error"]


def test_search_checks_category_before_query(client):
    response, _, db = _list(client, "/api/products?q=bot&category_id=abc")

    db.rpc.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"] == CATEGORY_ID_ERROR


# ============================================================
# 詳細
# ============================================================


def test_get_product_returns_item(client):
    response, query, _ = _get(client, f"/api/products/{CHATBOT_ID}", [_db_row(auth_email="secret@example.com")])

    query.select.assert_called_once_with(EXPECTED_COLUMNS)
    assert query.eq.call_args_list == BASE_FILTERS + [call("chatbot_id", CHATBOT_ID)]

    assert response.status_code == 200
    body = response.get_json()
    assert body["bot_name"] == "テストボット"
    assert body["username"] == "taro"
    assert body["category_id"] == 3
    assert "auth_email" not in body


def test_get_product_returns_404_when_not_found(client):
    response, _, _ = _get(client, "/api/products/00000000-0000-0000-0000-000000000000")

    assert response.status_code == 404
    assert response.get_json()["error"] == "商品が見つかりません"


def test_get_product_returns_400_for_invalid_id(client):
    response, _, db = _get(client, "/api/products/abc")

    db.table.assert_not_called()
    assert response.status_code == 400
    assert response.get_json()["error"] == "無効なchatbot_idです"


@pytest.mark.parametrize(
    "raw_id",
    [
        "urn:uuid:59e511a0-efcf-4aa8-98cf-d6fa5786e52b",
        "59e511a0efcf4aa898cfd6fa5786e52b",
        "59E511A0-EFCF-4AA8-98CF-D6FA5786E52B",
    ],
)
def test_get_product_normalizes_chatbot_id(client, raw_id):
    response, query, _ = _get(client, f"/api/products/{raw_id}", [_db_row()])

    assert query.eq.call_args_list[-1] == call("chatbot_id", CHATBOT_ID)
    assert response.status_code == 200


def test_get_product_returns_purchase_count(client):
    with patch("products.routes.supabase") as db:
        product_query = _chain([_db_row()])
        purchase_query = _chain([])

        purchase_result = _db_result([])
        purchase_result.count = 12
        purchase_query.execute.return_value = purchase_result

        db.table.side_effect = [product_query, purchase_query]

        response = client.get(f"/api/products/{CHATBOT_ID}")

    assert response.status_code == 200
    assert response.get_json()["purchase_count"] == 12

def test_get_product_returns_purchase_count(client):
    response, _, _ = _get(
        client,
        f"/api/products/{CHATBOT_ID}",
        [_db_row()],
        purchase_count=12,
    )

    assert response.status_code == 200
    assert response.get_json()["purchase_count"] == 12