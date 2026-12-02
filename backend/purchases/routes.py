import uuid

from flask import Blueprint, jsonify, request
from postgrest.exceptions import APIError

from common.auth_helper import get_current_user
from common.supabase_client import supabase

purchases_bp = Blueprint("purchases", __name__)

LOGIN_REQUIRED_ERROR = "ログインが必要です"
INVALID_ID_ERROR = "無効なchatbot_idです"
INVALID_TOTAL_ERROR = "expected_total(画面に表示している合計金額)を0以上の整数で指定してください"

DEFAULT_LIMIT = 20
MAX_LIMIT = 100
PAGING_ERROR = f"limit は1〜{MAX_LIMIT}、offset は0以上の整数で指定してください"

# DB関数 purchase_chatbots が RAISE EXCEPTION で返すエラーコードと、APIで返す内容の対応。
# 残高確認・購入記録の追加・コインの減算・カートからの削除を1トランザクションで行うため、
# 購入処理はすべてDB関数側にまとめている(supabase/migrations/20261114100000_create_purchase_functions.sql)。
PURCHASE_ERRORS = {
    "USER_NOT_FOUND": (401, LOGIN_REQUIRED_ERROR),
    "CART_EMPTY": (400, "カートに購入できる商品がありません"),
    "PRODUCT_NOT_FOUND": (404, "商品が見つかりません"),
    "OWN_PRODUCT": (400, "自分の商品は購入できません"),
    "ALREADY_PURCHASED": (409, "すでに購入済みの商品が含まれています"),
    "TOTAL_MISMATCH": (409, "商品の価格が変更されています。内容を確認してから購入してください"),
    "INSUFFICIENT_BALANCE": (400, "コインの残高が不足しています"),
}

# 購入したBotの項目。商品一覧(products/routes.py)の PRODUCT_COLUMNS と同じ項目を、
# purchases から chatbot を経由して取る。
# 買ったあとに出品取り消し・出品者退会になった商品も出し続けるため、
# is_listed の絞り込みも、出品者(users)の !inner も付けない。
CHATBOT_COLUMNS = (
    "chatbot!purchases_chatbot_id_fkey("
    "chatbot_id, bot_name, price, description, thumbnail_url, category_id, "
    "users!chatbot_creator_id_fkey(username), "
    "category(category_name))"
)
# rating / comment / update_at は、レビュー(reviews/routes.py)が purchases に保存している値
HISTORY_COLUMNS = (
    f"purchase_id, purchsed_at, payment_method, rating, comment, update_at, {CHATBOT_COLUMNS}"
)
PURCHASED_BOTS_COLUMNS = f"purchsed_at, {CHATBOT_COLUMNS}"


def _normalize_chatbot_id(value):
    """UUIDとして正しければ正規化した文字列、正しくなければNoneを返す"""
    if not isinstance(value, str):
        return None
    try:
        return str(uuid.UUID(value))
    except ValueError:
        return None


def _parse_expected_total(body):
    """
    expected_total(画面に表示している合計金額)を取り出す。
    画面上の金額と実際の金額が違うまま購入が通らないよう必須にしている。
    0以上の整数ならその値、未指定・不正ならNoneを返す。
    """
    value = body.get("expected_total")
    # bool は int のサブクラスなので、True/False を整数として受け付けないよう除外する
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        return None
    return value


def _parse_int(value, default):
    """未指定ならdefault、整数ならその値、整数でなければNoneを返す"""
    if value is None:
        return default
    try:
        return int(value)
    except ValueError:
        return None


def _parse_paging():
    """(limit, offset) を返す。不正な値ならNoneを返す"""
    limit = _parse_int(request.args.get("limit"), DEFAULT_LIMIT)
    offset = _parse_int(request.args.get("offset"), 0)
    if limit is None or offset is None or not (1 <= limit <= MAX_LIMIT) or offset < 0:
        return None
    return limit, offset


def _to_product(chatbot):
    """購入したBotの1件を、商品一覧(GET /api/products)と同じ8項目の辞書に変換する"""
    return {
        "chatbot_id": chatbot["chatbot_id"],
        "bot_name": chatbot["bot_name"],
        "price": chatbot["price"],
        "description": chatbot["description"],
        "thumbnail_url": chatbot["thumbnail_url"],
        "category_id": chatbot.get("category_id"),
        "username": (chatbot.get("users") or {}).get("username"),
        "category_name": (chatbot.get("category") or {}).get("category_name"),
    }


def _to_purchase(row):
    """購入履歴の1件。レビューは reviews/routes.py の返し方(rating / comment / reviewed_at)にそろえる"""
    review = None
    if row["rating"] is not None:
        review = {
            "rating": row["rating"],
            "comment": row["comment"],
            "reviewed_at": row["update_at"],
        }
    return {
        "purchase_id": row["purchase_id"],
        # DBの列名(綴りは purchsed_at のまま)をそのまま返す
        "purchsed_at": row["purchsed_at"],
        "payment_method": row["payment_method"],
        "review": review,
        **_to_product(row["chatbot"]),
    }


def _to_purchased_bot(row):
    return {"purchsed_at": row["purchsed_at"], **_to_product(row["chatbot"])}


def _fetch_page(query, limit, offset):
    """
    購入日時の新しい順に、指定した範囲を取得する。
    カート購入では、1回のトランザクションの中で追加した購入記録の purchsed_at が
    すべて同じ値になるため、purchase_id でも並べて、ページの切れ目で順番が変わらないようにする。
    """
    return (
        query.order("purchsed_at", desc=True)
        .order("purchase_id", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )


def _purchase(buyer_id, chatbot_ids, expected_total):
    try:
        response = supabase.rpc(
            "purchase_chatbots",
            {
                "p_buyer_id": buyer_id,
                "p_chatbot_ids": chatbot_ids,
                "p_expected_total": expected_total,
            },
        ).execute()
    except APIError as e:
        error = PURCHASE_ERRORS.get(getattr(e, "message", None))
        if error is None:
            raise
        status, message = error
        body = {"error": message}
        # 商品が原因のエラーは、DB関数が DETAIL に原因の chatbot_id を入れて返す
        if getattr(e, "details", None):
            body["chatbot_id"] = e.details
        return jsonify(body), status

    return jsonify(response.data), 201


def _read_body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else {}


@purchases_bp.get("")
def list_purchases():
    """
    ログイン中のユーザーの購入履歴(購入日時の新しい順)。
    履歴から非表示にした購入(is_deleted = true)は含めない。
    """
    current_user = get_current_user()
    if current_user is None:
        return jsonify({"error": LOGIN_REQUIRED_ERROR}), 401

    paging = _parse_paging()
    if paging is None:
        return jsonify({"error": PAGING_ERROR}), 400
    limit, offset = paging

    query = (
        supabase.table("purchases")
        .select(HISTORY_COLUMNS)
        .eq("buyer_id", current_user["user_id"])
        .eq("is_deleted", False)
    )
    response = _fetch_page(query, limit, offset)
    return jsonify([_to_purchase(row) for row in response.data])


@purchases_bp.get("/bots")
def list_purchased_bots():
    """
    ログイン中のユーザーが購入したチャットボットの一覧(購入日時の新しい順)。
    購入済みかどうかは is_deleted に関係なく判定する(購入・レビューと同じ方針)。
    同じBotは購入できないので、1つのBotは1行になる。
    """
    current_user = get_current_user()
    if current_user is None:
        return jsonify({"error": LOGIN_REQUIRED_ERROR}), 401

    paging = _parse_paging()
    if paging is None:
        return jsonify({"error": PAGING_ERROR}), 400
    limit, offset = paging

    query = (
        supabase.table("purchases")
        .select(PURCHASED_BOTS_COLUMNS)
        .eq("buyer_id", current_user["user_id"])
    )
    response = _fetch_page(query, limit, offset)
    return jsonify([_to_purchased_bot(row) for row in response.data])


@purchases_bp.post("/cart")
def purchase_cart():
    """カート内の商品をまとめて購入する"""
    current_user = get_current_user()
    if current_user is None:
        return jsonify({"error": LOGIN_REQUIRED_ERROR}), 401

    expected_total = _parse_expected_total(_read_body())
    if expected_total is None:
        return jsonify({"error": INVALID_TOTAL_ERROR}), 400

    return _purchase(current_user["user_id"], None, expected_total)


@purchases_bp.post("")
def purchase_product():
    """指定した商品を1つ購入する"""
    current_user = get_current_user()
    if current_user is None:
        return jsonify({"error": LOGIN_REQUIRED_ERROR}), 401

    body = _read_body()
    chatbot_id = _normalize_chatbot_id(body.get("chatbot_id"))
    if chatbot_id is None:
        return jsonify({"error": INVALID_ID_ERROR}), 400

    expected_total = _parse_expected_total(body)
    if expected_total is None:
        return jsonify({"error": INVALID_TOTAL_ERROR}), 400

    return _purchase(current_user["user_id"], [chatbot_id], expected_total)