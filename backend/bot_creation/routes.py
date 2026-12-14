import io
import logging
import uuid
import re

from flask import Blueprint, current_app, request, jsonify
try:
    from pypdf import PdfReader
except ImportError:
    try:
        from PyPDF2 import PdfReader
    except ImportError:
        class PdfReader:
            def __init__(self, *args, **kwargs):
                raise RuntimeError("pypdf(またはPyPDF2)がインストールされていません")

from common.supabase_client import supabase
from common.auth_helper import get_current_user

logger = logging.getLogger(__name__)

bot_creation_bp = Blueprint("bot_creation", __name__)

# --- 仮の上限設定(あとで変更しやすいよう、定数として一箇所にまとめる) ---
MAX_FILE_SIZE_MB = 20
MAX_PAGE_COUNT = 50
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

BOT_PDF_BUCKET = "bot_pdfs"
DEFAULT_IS_LISTED = False


def _sanitize_extracted_text(text: str) -> str:
    # DB保存前に、PostgreSQLのtext型が扱えない制御文字を除去する。
    # - NULバイト(\\x00): PostgreSQLのtext型は保存できず、insert失敗の原因になる
    # - その他の制御文字(\\x01-\\x08, \\x0b, \\x0c, \\x0e-\\x1f): 表示・処理上問題を起こしうる
    # - タブ(\\t)・改行(\\n)・復帰(\\r)は、通常のテキストとして扱いたいので除去しない
    if not text:
        return text
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)

def _extract_text_from_pdf(file_bytes: bytes) -> str:
    """PDFのバイナリデータから、テキスト部分だけを抜き出す"""
    reader = PdfReader(io.BytesIO(file_bytes))
    text = ""
    for page in reader.pages:
        page_text = page.extract_text()
        if page_text:
            text += page_text + "\n"
    return _sanitize_extracted_text(text)


def _validate_pdf(file, file_bytes: bytes) -> str | None:
    """PDFの形式・サイズ・ページ数をチェックする。問題があればエラーメッセージ、なければNone"""
    if not file.filename.lower().endswith(".pdf"):
        return "PDFファイルではありません"

    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        return f"ファイルサイズが上限({MAX_FILE_SIZE_MB}MB)を超えています"

    try:
        reader = PdfReader(io.BytesIO(file_bytes))
        if len(reader.pages) > MAX_PAGE_COUNT:
            return f"ページ数が上限({MAX_PAGE_COUNT}ページ)を超えています"
    except Exception:
        return "PDFの読み込みに失敗しました(壊れている可能性があります)"

    return None

def ingest_pdf(chatbot_id: str, pdf_id: str, file_bytes: bytes, file_name: str) -> None:
    """
    rag.service.ingest_pdf を呼ぶ。rag は使うときに読み込む。
    （ファイルの先頭で読み込むと、RAGの設定ミスやライブラリ不足で、
      ボット作成と関係ないAPIまで含めてバックエンド全体が起動しなくなるため）
    """
    try:
        from rag.service import ingest_pdf as rag_ingest_pdf
    except Exception as error:
        # 読み込みの失敗はサーバー側の問題。ValueError のままだと「PDFの中身の問題」と区別できないので変える
        raise RuntimeError("RAGを読み込めませんでした") from error
    rag_ingest_pdf(chatbot_id, pdf_id, file_bytes, file_name)

PDF_TEXT_UNREADABLE = "文字を読み取れませんでした。文字を選択できるPDF（スキャンしたものではないPDF）を使ってください"
SERVER_INGEST_FAILED = "サーバーで処理できませんでした。時間をおいてもう一度お試しください"

def _ingest_or_rollback(chatbot_id: str, pdf_id: str, file_path: str, file_bytes: bytes, file_name: str) -> None:
    """
    PDFをRAG用に取り込む。失敗したら保存を取り消し、
    ユーザーがすべきことを書いた ValueError を投げる（_process_pdfs が failed に入れる）。
    """
    try:
        ingest_pdf(chatbot_id, pdf_id, file_bytes, file_name)
        return
    except ValueError:
        # 文字がない・読み込めないなど、PDFの中身の問題
        logger.warning("[ingest] PDFから文章を取り出せませんでした: %s", file_name)
        reason = PDF_TEXT_UNREADABLE
    except Exception:
        # モデルの読み込み、OpenAI、DBなど、サーバー側の問題
        logger.exception("[ingest] RAG取り込みに失敗しました: %s", file_name)
        reason = SERVER_INGEST_FAILED

    # 保存を取り消す（bot_chunk は bot_pdf を消すと一緒に消える）
        # 保存を取り消す（bot_chunk は bot_pdf を消すと一緒に消える）。
    # 片方が失敗しても、もう片方は必ず試すよう別々に行う
    try:
        supabase.table("bot_pdf").delete().eq("pdf_id", pdf_id).execute()
    except Exception:
        logger.exception("[ingest] 取り込みに失敗したPDFを bot_pdf から削除できませんでした: %s", file_name)
    try:
        supabase.storage.from_(BOT_PDF_BUCKET).remove([file_path])
    except Exception:
        logger.exception("[ingest] 取り込みに失敗したPDFを Storage から削除できませんでした: %s", file_name)
    
    raise ValueError(reason)


def _upload_single_pdf(chatbot_id: str, file) -> dict:
    """PDF1件を検証・アップロード・DB登録する。成功情報を返し、失敗時は例外を投げる"""
    file_bytes = file.read()

    error = _validate_pdf(file, file_bytes)
    if error:
        raise ValueError(error)

    # Supabase Storageのオブジェクトキーには日本語などを含む元ファイル名を使わない。
    # 利用者向けの元ファイル名は、下のfile_name列へそのまま保存する。
    unique_name = f"{uuid.uuid4().hex}.pdf"
    file_path = f"{chatbot_id}/{unique_name}"

    supabase.storage.from_(BOT_PDF_BUCKET).upload(
        file_path,
        file_bytes,
        {"content-type": "application/pdf"},
    )

    extracted_text = _extract_text_from_pdf(file_bytes)

    result = supabase.table("bot_pdf").insert({
        "chatbot_id": chatbot_id,
        "file_path": file_path,
        "file_name": file.filename,
        "extracted_text": extracted_text,
    }).execute()

    pdf_id = result.data[0]["pdf_id"]

    # RAG用にチャンク化して保存する。失敗したら保存を取り消し、理由つきで failed に入る
    _ingest_or_rollback(chatbot_id, pdf_id, file_path, file_bytes, file.filename)

    return {
        "pdf_id": pdf_id,
        "file_name": file.filename,
    }


def _process_pdfs(chatbot_id: str, files) -> tuple[list, list]:
    """複数PDFを1件ずつ処理し、(成功リスト, 失敗リスト)を返す"""
    uploaded = []
    failed = []

    for file in files:
        try:
            uploaded.append(_upload_single_pdf(chatbot_id, file))
        except Exception as e:
            failed.append({"file_name": file.filename, "reason": str(e)})

    return uploaded, failed


@bot_creation_bp.route("", methods=["POST"])
def create_bot_with_pdfs():
    current_user = get_current_user()
    if not current_user:
        return jsonify({"error": "ログインが必要です"}), 401

    creator_id = current_user["user_id"]
    bot_name = request.form.get("bot_name")
    description = request.form.get("description")
    category_id = request.form.get("category_id")

    if not bot_name:
        return jsonify({"error": "bot_name は必須です"}), 400

    files = request.files.getlist("files")
    if not files:
        return jsonify({"error": "PDFファイルが送られていません"}), 400

    try:
        chatbot_result = supabase.table("chatbot").insert({
            "bot_name": bot_name,
            "description": description,
            "category_id": category_id,
            "creator_id": creator_id,
            "is_listed": DEFAULT_IS_LISTED,
        }).execute()
    except Exception as e:
        return jsonify({"error": f"チャットボットの登録に失敗しました: {str(e)}"}), 500

    chatbot_id = chatbot_result.data[0]["chatbot_id"]

    uploaded, failed = _process_pdfs(chatbot_id, files)

    if not uploaded:
        try:
            (
                supabase.table("chatbot")
                .delete()
                .eq("chatbot_id", chatbot_id)
                .eq("creator_id", creator_id)
                .execute()
            )
        except Exception:
            current_app.logger.exception(
                "PDFを保存できなかったチャットボットの削除に失敗しました"
            )
            return jsonify({
                "error": "チャットボット作成の後片付けに失敗しました",
                "failed": failed,
            }), 500

        return jsonify({
            "error": "PDFを保存できなかったため、チャットボットを作成できませんでした",
            "failed": failed,
        }), 400

    return jsonify({
        "message": f"チャットボットを作成し、{len(uploaded)}件のPDFを保存しました",
        "chatbot_id": chatbot_id,
        "uploaded": uploaded,
        "failed": failed,
    }), 201
