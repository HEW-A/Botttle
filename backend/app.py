import logging
import os

from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.exceptions import HTTPException
from common.supabase_client import supabase

from auth.routes import auth_bp
from bot_creation.routes import bot_creation_bp
from bot_chat.routes import bot_chat_bp 
from products.routes import products_bp
from categories.routes import categories_bp
from botarena.routes import botarena_bp
from cart.routes import cart_bp
from favorites.routes import favorites_bp
from listings.routes import listings_bp
from purchases.routes import purchases_bp
from reviews.routes import reviews_bp
from coins.routes import coins_bp
from users.routes import users_bp
from common.test import common_bp


# backend/.env ファイルを読み込み、以降の os.getenv() で値を使えるようにする
load_dotenv()


def create_app():
    app = Flask(__name__)

    # 開発中は指定URLのNuxtからのアクセスのみ許可
    # Cookieでセッションを扱うため、Cookie付きリクエストを許可する
    # SameSite=LaxのCookieは"localhost"と"127.0.0.1"を別サイト扱いするため送信されない。
    # frontendの接続先(NUXT_PUBLIC_API_BASE)と揃えて127.0.0.1に統一する
    CORS(app, origins=["http://127.0.0.1:3000"], supports_credentials=True)

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(bot_creation_bp, url_prefix="/api/bots")
    app.register_blueprint(bot_chat_bp, url_prefix="/api/bots")
    app.register_blueprint(products_bp, url_prefix="/api/products")
    # レビューは商品に対するものなので /api/products/<chatbot_id>/reviews などに置く
    app.register_blueprint(reviews_bp, url_prefix="/api/products")
    app.register_blueprint(categories_bp, url_prefix="/api/categories")
    app.register_blueprint(botarena_bp, url_prefix="/api/botarena")
    app.register_blueprint(cart_bp, url_prefix="/api/cart")
    app.register_blueprint(listings_bp, url_prefix="/api/listings")
    app.register_blueprint(purchases_bp, url_prefix="/api/purchases")
    app.register_blueprint(coins_bp, url_prefix="/api/coins")
    app.register_blueprint(users_bp, url_prefix="/api/users")
    app.register_blueprint(common_bp, url_prefix="/api/common")
    app.register_blueprint(favorites_bp, url_prefix="/api/favorites")

    # 未処理の例外がdebugモードのインタラクティブデバッガー(CORSヘッダーが付かない)に
    # 渡ってしまうのを防ぎ、常にCORSヘッダー付きのJSONエラーを返すようにする
    @app.errorhandler(Exception)
    def handle_unexpected_error(e):
        if isinstance(e, HTTPException):
            return e
        app.logger.exception("Unexpected error")
        return jsonify({"error": "サーバー内部でエラーが発生しました"}), 500

    @app.route("/api/health")
    def health():
        return {"status": "ok"}

    # GET /api/botttles へのリクエストを受け取り、Supabaseのテストデータを返すAPI
    @app.get("/api/botttles")
    def get_botttles():
        # botttles テーブルをSupabaseから取得する
        response = supabase.table("botttles").select("*").execute()
        # Supabaseの取得結果をNuxtが受け取れるJSON形式にして返す
        return jsonify(response.data)

    return app

def warm_up_rag():
    """
    RAGの埋め込みモデルを起動時に読み込んでおく。
    最初のPDFアップロードや質問で、モデルの読み込み（初回はダウンロード）を待たずに済む。
    失敗してもRAG以外のAPIは使えるよう、ログだけ残して起動を続ける。
    """
    try:
        from rag.embedder import warm_up
        warm_up()
    except Exception:
        logging.getLogger(__name__).exception("RAGのモデルを起動時に読み込めませんでした")


if __name__ == "__main__":
    app = create_app()
    # debug の自動再起動では親プロセスでも実行されるので、実際に動く子プロセスでだけ読み込む
    if os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        warm_up_rag()
    app.run(debug=True, host="127.0.0.1", port=5000)
