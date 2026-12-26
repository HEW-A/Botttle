import logging
import os

from flask import Blueprint, request, jsonify

from common.supabase_client import create_auth_client, supabase

from common.auth_helper import get_current_user

auth_bp = Blueprint("auth", __name__)

# 本番環境ではCookieにSecure属性を付ける（HTTPSでのみ送信）
COOKIE_SECURE = os.getenv("FLASK_ENV") == "production"
ACCESS_TOKEN_COOKIE = "access_token"
REFRESH_TOKEN_COOKIE = "refresh_token"

# 連絡先メールを入力しなかったユーザー向けに、Supabase Auth用のダミーメールを発行するドメイン
DUMMY_EMAIL_DOMAIN = "users.botttle.internal"

MIN_PASSWORD_LENGTH = 8
# users テーブルの user_id / username は varchar(20)。DB で弾かれる前にここで確かめる
MAX_USER_ID_LENGTH = 20
MAX_USERNAME_LENGTH = 20


def _set_session_cookies(response, session):
    """Supabaseのセッション情報をhttponly Cookieとしてレスポンスに乗せる"""
    response.set_cookie(
        ACCESS_TOKEN_COOKIE,
        session.access_token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="Lax",
    )
    response.set_cookie(
        REFRESH_TOKEN_COOKIE,
        session.refresh_token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="Lax",
    )


def _clear_session_cookies(response):
    response.delete_cookie(ACCESS_TOKEN_COOKIE)
    response.delete_cookie(REFRESH_TOKEN_COOKIE)


def _find_user_row(column, value):
    """usersテーブルを指定カラムで検索し、1件目（無ければNone）を返す"""
    result = supabase.table("users").select("*").eq(column, value).limit(1).execute()
    return result.data[0] if result.data else None


# 新規登録のapi
@auth_bp.route("/signup", methods=["POST"])
def signup():
    data = request.get_json()
    user_id = data.get("user_id")
    username = data.get("username")
    password = data.get("password")
    email = data.get("email") or None

    if not user_id or not username or not password:
        return jsonify({"error": "user_id と username と password は必須です"}), 400

    if not isinstance(user_id, str) or not isinstance(username, str):
        return jsonify({"error": "user_id と username は文字列で指定してください"}), 400

    if len(user_id) > MAX_USER_ID_LENGTH:
        return jsonify({"error": f"ユーザーIDは{MAX_USER_ID_LENGTH}文字以内で入力してください"}), 400

    if len(username) > MAX_USERNAME_LENGTH:
        return jsonify({"error": f"ユーザーネームは{MAX_USERNAME_LENGTH}文字以内で入力してください"}), 400

    if len(password) < MIN_PASSWORD_LENGTH:
        return jsonify({"error": f"パスワードは{MIN_PASSWORD_LENGTH}文字以上で入力してください"}), 400

    if _find_user_row("user_id", user_id):
        return jsonify({"error": "このユーザーIDは既に使用されています"}), 400

    # 連絡先メール未入力の場合は、Supabase Auth用のダミーメールを生成する
    auth_email = email or f"{user_id}@{DUMMY_EMAIL_DOMAIN}"

    try:
        # 共有クライアントのセッションを汚さないよう、使い捨てのクライアントで登録する
        result = create_auth_client().auth.sign_up({
            "email": auth_email,
            "password": password,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 400

    try:
        supabase.table("users").insert({
            "supabase_uid": result.user.id,
            "user_id": user_id,
            "username": username,
            "auth_email": auth_email,
            "user_mailaddless": email,
        }).execute()
    except Exception as e:
        return jsonify({"error": str(e)}), 400

    response = jsonify({
        "message": "登録に成功しました",
        "user_id": user_id,
        "username": username,
    })
    response.status_code = 201

    # メール確認が無効な設定の場合、sign_up直後にセッションが発行されるのでCookieを乗せる
    if result.session:
        _set_session_cookies(response, result.session)

    return response

# ログインのapi
@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json()
    user_id = data.get("user_id")
    password = data.get("password")

    if not user_id or not password:
        return jsonify({"error": "user_id と password は必須です"}), 400

    user_row = _find_user_row("user_id", user_id)
    if not user_row:
        return jsonify({"error": "ユーザーIDまたはパスワードが正しくありません"}), 401

    # 既にログイン中の場合は、Cookieの既存セッションを確認して二重ログインを弾く
    current_user = get_current_user()
    if current_user:
        if current_user["user_id"] == user_row["user_id"]:
            return jsonify({
                "message": "既にログインしています",
                "user_id": current_user["user_id"],
                "username": current_user["username"],
                "email": current_user["user_mailaddless"],
            })
        return jsonify({"error": "既に別のアカウントでログインしています。ログアウトしてからお試しください"}), 409

    try:
        # 共有クライアントのセッションを汚さないよう、使い捨てのクライアントでサインインする
        result = create_auth_client().auth.sign_in_with_password({
            "email": user_row["auth_email"],
            "password": password,
        })
    except Exception:
        logging.exception("ログイン処理でエラーが発生しました")
        return jsonify({"error": "ユーザーIDまたはパスワードが正しくありません"}), 401

    response = jsonify({
        "message": "ログインに成功しました",
        "user_id": user_row["user_id"],
        "username": user_row["username"],
        "email": user_row["user_mailaddless"],
    })
    _set_session_cookies(response, result.session)

    return response


# ログアウトのapi
@auth_bp.route("/logout", methods=["POST"])
def logout():
    response = jsonify({"message": "ログアウトしました"})
    _clear_session_cookies(response)
    return response


# ログイン中のユーザー情報を返すapi（Cookieのaccess_tokenをSupabaseで検証）
@auth_bp.route("/me", methods=["GET"])
def me():
    user_row = get_current_user()
    if not user_row:
        return jsonify({"error": "ログインしていません"}), 401

    return jsonify({
        "user_id": user_row["user_id"],
        "username": user_row["username"],
        "email": user_row["user_mailaddless"],
    }), 200