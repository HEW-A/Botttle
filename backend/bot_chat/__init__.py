import logging

from flask import Blueprint

logger = logging.getLogger(__name__)


def _load_blueprint():
    """
    チャットAPIのブループリントを読み込む。
    チャットAPIは RAG（埋め込みモデルなど）に依存するので、RAG の設定ミスやライブラリ不足で
    読み込めないときは、空のブループリントを返す（チャットAPI以外は起動できるようにするため）。
    """
    try:
        from bot_chat.routes import bot_chat_bp
        return bot_chat_bp
    except Exception:
        logger.exception("チャットAPIを読み込めなかったため、チャットAPIなしで起動します")
        return Blueprint("bot_chat", __name__)


bot_chat_bp = _load_blueprint()