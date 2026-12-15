import re
import uuid

from flask import Blueprint, jsonify, request

from common.supabase_client import supabase

products_bp = Blueprint("products", __name__)

# users は cart / favorite_bot などを経由した関係とも解釈できて曖昧になるため、
# chatbot.creator_id の外部キー名を明示する。
# !inner にすると、退会済みユーザーの行は結合の段階で除外される。
PRODUCT_COLUMNS = (
    "chatbot_id, bot_name, price, description, thumbnail_url, category_id, "
    "users!chatbot_creator_id_fkey!inner(username), "
    "category(category_name)"
)

DEFAULT_LIMIT = 20
MAX_LIMIT = 100
PAGING_ERROR = f"limit は1〜{MAX_LIMIT}、offset は0以上の整数で指定してください"

MAX_QUERY_LENGTH = 100
MAX_TERMS = 10
QUERY_TOO_LONG_ERROR = f"検索キーワードは{MAX_QUERY_LENGTH}文字以内で指定してください"
TOO_MANY_TERMS_ERROR = f"検索キーワードは{MAX_TERMS}語以内で指定してください"

# 並び順。未指定なら、キーワードありは relevance、なしは new。
# それぞれの意味は supabase/migrations の list_products 関数のコメントを参照
SORT_OPTIONS = (
    "new",
    "relevance",
    "popular",
    "purchases",
    "rating",
    "reviews",
    "price_asc",
    "price_desc",
)
SORT_ERROR = f"sort は {', '.join(SORT_OPTIONS)} のどれかを指定してください"

# chatbot.price は integer
PRICE_MAX = 2147483647
PRICE_ERROR = f"min_price・max_price は0〜{PRICE_MAX}の整数で指定してください"
PRICE_RANGE_ERROR = "min_price は max_price 以下で指定してください"

# category.category_id は smallint で、1から採番される
CATEGORY_ID_MIN = 1
CATEGORY_ID_MAX = 32767
CATEGORY_ID_ERROR = f"category_id は{CATEGORY_ID_MIN}〜{CATEGORY_ID_MAX}の整数で指定してください"
# 半角数字だけを許可する(後ろの空白・符号・小数点・全角は400にする)
CATEGORY_ID_PATTERN = re.compile(r"[0-9]+")
PRICE_PATTERN = CATEGORY_ID_PATTERN


# APIで返す商品の項目(一覧・検索・詳細で共通)。項目を増やすときはここに足す
PRODUCT_FIELDS = (
    "chatbot_id",
    "bot_name",
    "price",
    "description",
    "thumbnail_url",
    "category_id",
    "username",
    "category_name",
)


# 一覧・検索で返す集計の項目。詳細では、このうち review_count と rating_avg だけを返す
# (purchase_count は返さない。詳細の項目は get_product の中で足している)
STATS_FIELDS = ("purchase_count", "review_count", "rating_avg")
LIST_FIELDS = PRODUCT_FIELDS + STATS_FIELDS


def _pick_product_fields(row, fields=PRODUCT_FIELDS):
    """平らな1行から、APIで返す項目だけを取り出す"""
    return {field: row.get(field) for field in fields}


def _to_product(row):
    """一覧・詳細のクエリの1行を、APIで返す項目の辞書に変換する"""
    # username / category_name は結合先のオブジェクトに入っているので、平らにしてから取り出す
    return _pick_product_fields(
        {
            **row,
            "username": (row.get("users") or {}).get("username"),
            "category_name": (row.get("category") or {}).get("category_name"),
        }
    )


def _parse_int(value, default):
    """未指定ならdefault、整数ならその値、整数でなければNoneを返す"""
    if value is None:
        return default
    try:
        return int(value)
    except ValueError:
        return None


def _parse_category_id(value):
    """
    指定なしならNone、正しい値ならint、不正な値なら False を返す。
    - 未指定・空・半角スペースだけ(何個でも)は、指定なしとして扱う
    - 先頭の半角スペース1個だけは無視する(" 1" は 1)
    - 先頭に2個以上、後ろに空白、全角スペースなどは不正(400)
    DBの smallint の範囲外をそのまま渡すとDB側で500になるため、ここで止める。
    """
    if value is None or value.strip(" ") == "":
        return None
    if value.startswith(" "):
        value = value[1:]
    if not CATEGORY_ID_PATTERN.fullmatch(value):
        return False
    number = int(value)
    if not (CATEGORY_ID_MIN <= number <= CATEGORY_ID_MAX):
        return False
    return number


def _parse_price(value):
    """
    指定なし(未指定・空)ならNone、正しい値ならint、不正な値なら False を返す。
    半角数字だけを許可する(空白・符号・小数点・全角は不正)。
    DBの integer の範囲外をそのまま渡すとDB側で500になるため、ここで止める。
    """
    if value is None or value == "":
        return None
    if not PRICE_PATTERN.fullmatch(value):
        return False
    number = int(value)
    if number > PRICE_MAX:
        return False
    return number


def _listed_products_query():
    """出品中で、出品者が退会していない商品のクエリ(詳細で使う)"""
    return (
        supabase.table("chatbot")
        .select(PRODUCT_COLUMNS)
        .eq("is_listed", True)
        .eq("users.is_withdrawn", False)
    )


def _rating_summary(chatbot_id):
    """
    商品の★の平均と件数を (rating_avg, review_count) で返す。
    商品のレビュー一覧(reviews/routes.py)と同じDB関数 get_product_reviews を使うので、
    数え方(退会した購入者は数えない・コメントがなくても数える)と丸め方(小数1桁の四捨五入)が、
    一覧のカード(list_products)・レビュー欄と同じになる。
    p_limit = 0 なので、レビューの行は取らず、平均と件数だけを受け取る。
    関数は、出品中でない・出品者が退会済みの商品なら null を返す。
    その場合や、レビューが1件もない場合は (None, 0) を返す。
    """
    response = supabase.rpc(
        "get_product_reviews",
        {"p_chatbot_id": chatbot_id, "p_limit": 0, "p_offset": 0},
    ).execute()
    summary = response.data or {}
    return summary.get("rating_avg"), summary.get("review_count", 0)


@products_bp.route("")
def list_products():
    limit = _parse_int(request.args.get("limit"), DEFAULT_LIMIT)
    offset = _parse_int(request.args.get("offset"), 0)

    if limit is None or offset is None or not (1 <= limit <= MAX_LIMIT) or offset < 0:
        return jsonify({"error": PAGING_ERROR}), 400

    category_id = _parse_category_id(request.args.get("category_id"))
    if category_id is False:
        return jsonify({"error": CATEGORY_ID_ERROR}), 400

    min_price = _parse_price(request.args.get("min_price"))
    max_price = _parse_price(request.args.get("max_price"))
    if min_price is False or max_price is False:
        return jsonify({"error": PRICE_ERROR}), 400
    if min_price is not None and max_price is not None and min_price > max_price:
        return jsonify({"error": PRICE_RANGE_ERROR}), 400

    # 検索フォームの送信時に q 付きで呼ばれる。未指定・空白だけならキーワードで絞り込まない
    keyword = request.args.get("q", "").strip()
    if len(keyword) > MAX_QUERY_LENGTH:
        return jsonify({"error": QUERY_TOO_LONG_ERROR}), 400

    terms = _split_terms(keyword)
    if len(terms) > MAX_TERMS:
        return jsonify({"error": TOO_MANY_TERMS_ERROR}), 400

    sort = request.args.get("sort") or ("relevance" if keyword else "new")
    if sort not in SORT_OPTIONS:
        return jsonify({"error": SORT_ERROR}), 400

    # 絞り込みと並び順は supabase/migrations の list_products 関数で行う
    # (購入数・レビュー数での並び替えに集計が必要なため、一覧も検索も関数にまとめている)
    response = supabase.rpc(
        "list_products",
        {
            "p_query": keyword,
            "p_terms": terms,
            "p_category_id": category_id,
            "p_min_price": min_price,
            "p_max_price": max_price,
            "p_sort": sort,
            "p_limit": limit,
            "p_offset": offset,
        },
    ).execute()

    # 関数は username / category_name を結合済みの列として返すので、そのまま取り出す
    return jsonify([_pick_product_fields(row, LIST_FIELDS) for row in response.data])


def _split_terms(query):
    """空白(全角スペースも含む)で区切り、大文字・小文字違いの重複を除いた語のリストを返す"""
    terms = {}
    for term in query.split():
        terms.setdefault(term.lower(), term)
    return list(terms.values())


@products_bp.route("/<chatbot_id>")
def get_product(chatbot_id):
    try:
        # urn:uuid: 形式やハイフンなしもUUIDとして通るため、
        # 正規化した文字列をクエリに使う(元の文字列は渡さない)
        normalized_id = str(uuid.UUID(chatbot_id))
    except ValueError:
        return jsonify({"error": "無効なchatbot_idです"}), 400

    response = _listed_products_query().eq("chatbot_id", normalized_id).execute()
    if not response.data:
        return jsonify({"error": "商品が見つかりません"}), 404

    rating_avg, review_count = _rating_summary(normalized_id)
    return jsonify(
        {
            **_to_product(response.data[0]),
            "rating_avg": rating_avg,
            "review_count": review_count,
        }
    )