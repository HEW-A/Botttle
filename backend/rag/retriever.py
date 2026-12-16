"""
ベクトル検索
質問を埋め込み → Supabase の検索関数（rpc）で候補を取得
→ キーワード一致・文書情報・ファイル指定で並べ替え → LLM に渡す文脈を作る
"""

import re

from rag import config
from rag.db import get_supabase
from rag.embedder import embed_query

MIN_SIMILARITY = 0.0        # 低すぎる候補を捨てたいときに上げる（e5なら0.75前後から調整）
KEYWORD_WEIGHT = 0.01       # キーワード1件一致あたりの加点
KEYWORD_MAX = 20            # キーワード加点の上限（長いチャンクが有利になりすぎないように）
DOC_INFO_BONUS = 1.0        # 「機種名」などの質問で文書情報を最優先にする


def bigrams(text):
    """日本語は単語の区切りがないので、2文字ずつに分ける"""
    text = re.sub(r"\s+", "", text or "")
    return {text[i:i + 2] for i in range(len(text) - 1)}


def _bot_files(chatbot_id):
    """ボットの資料の一覧 [{"pdf_id", "file_name"}, ...]"""
    res = (
        get_supabase().table("bot_pdf")
        .select("pdf_id, file_name")
        .eq("chatbot_id", str(chatbot_id))
        .execute()
    )
    return res.data or []


def _target_files(text, files):
    """
    文に書かれたファイル名（複数可）の資料を、ボットの資料全体から見つける。
    ・ファイル名の前後が英数字などに続いていたら、別の名前の一部とみなして選ばない
    ・長いファイル名から順に探し、見つかった部分は消してから短いファイル名を探す
      （「manual-a.pdf」と書いたときに「a.pdf」まで選ばないため）
    """
    text = (text or "").lower()
    names = sorted({f["file_name"].lower() for f in files if f["file_name"]}, key=len, reverse=True)
    found = set()
    for name in names:
        pattern = rf"(?<![a-z0-9_.\-]){re.escape(name)}(?![a-z0-9_])"
        if re.search(pattern, text):
            found.add(name)
            text = re.sub(pattern, " ", text)
    return [f for f in files if f["file_name"] and f["file_name"].lower() in found]


def _match(chatbot_id, query_vec, pdf_id=None):
    """検索関数（rpc）で候補を取る。pdf_id を渡すと、その資料だけを検索する"""
    params = {
        "p_chatbot_id": str(chatbot_id),
        "query_embedding": query_vec,
        "match_count": config.SEARCH_CANDIDATES,
    }
    if pdf_id:
        params["p_pdf_id"] = str(pdf_id)
    res = get_supabase().rpc(config.MATCH_FUNCTION, params).execute()
    return [r for r in (res.data or []) if r["similarity"] >= MIN_SIMILARITY]


def search(chatbot_id, question, top_k=None, previous=""):
    """
    指定ボットのチャンクを、関連度の高い順に返す
    previous : 直前のユーザーの質問。「それはいくら？」のような続きの質問でも
               資料が見つかるように、検索文に足す
    """
    top_k = top_k or config.TOP_K
    query = f"{question}\n{previous}" if previous else question
    query_vec = embed_query(query)

    # 質問でファイルが指定されていれば、その資料ごとに検索する
    # （全体の上位だけを見ると、他の資料のチャンクで埋まって指定した資料が漏れることがあるため）
    # 今回の質問の指定を優先し、今回の質問に指定がないときだけ直前の質問の指定を使う
    files = _bot_files(chatbot_id)
    targets = _target_files(question, files) or _target_files(previous, files)
    if targets:
        rows = []
        for target in targets:
            rows.extend(_match(chatbot_id, query_vec, target["pdf_id"]))
    else:
        rows = _match(chatbot_id, query_vec)

    # 指定した資料に候補がなければ、他の資料では答えずに「見つからない」とする
    if not rows:
        return []

    # 意味の近さ ＋ キーワード一致 ＋ 文書情報の優先
    q_grams = bigrams(query)
    wants_doc_info = any(word in query for word in config.DOC_INFO_WORDS)

    for r in rows:
        overlap = len(q_grams & bigrams(r["content"]))
        r["score"] = r["similarity"] + KEYWORD_WEIGHT * min(overlap, KEYWORD_MAX)
        if r.get("is_doc_info") and wants_doc_info:
            r["score"] += DOC_INFO_BONUS

    rows.sort(key=lambda r: r["score"], reverse=True)

    # 複数ファイルを比較する質問では、各ファイルの最上位を必ず残す
    guaranteed = []
    if len(targets) > 1:
        for target in targets:
            best = next((r for r in rows if r["pdf_id"] == target["pdf_id"]), None)
            if best:
                guaranteed.append(best)

    selected = list({r["chunk_id"]: r for r in guaranteed + rows}.values())
    return selected[:max(top_k, len(guaranteed))]


def _label(chunk):
    """出典の表示名"""
    if chunk.get("is_doc_info"):
        return f"{chunk['file_name']} [文書情報]"
    page = f" p.{chunk['page']}" if chunk.get("page") else ""
    return f"{chunk['file_name']}{page}"


def _block(chunk):
    return f"[資料: {_label(chunk)}]\n{chunk['content']}"


def fit_context(chunks):
    """MAX_CONTEXT_CHARS に収まる分だけ、上位から順にチャンクを選ぶ"""
    selected, total = [], 0
    for c in chunks:
        size = len(_block(c)) + (2 if selected else 0)   # 区切りの "\n\n" 分
        if total + size > config.MAX_CONTEXT_CHARS:
            continue   # 大きすぎるものは飛ばして、次の小さいチャンクを試す
        selected.append(c)
        total += size
    return selected


def build_context(chunks):
    """
    LLM に渡す文脈。出典が分かるように資料名とページを付ける。
    事前に fit_context() で文字数を収めておくこと。
    """
    return "\n\n".join(_block(c) for c in chunks)


def to_sources(chunks):
    """フロントに返す出典一覧（同じ資料・ページは1つにまとめる）"""
    seen, sources = set(), []
    for c in chunks:
        if c.get("is_doc_info"):
            continue  # 文書情報はユーザー向けの出典には出さない
        key = (c["file_name"], c.get("page"))
        if key in seen:
            continue
        seen.add(key)
        sources.append({
            "file_name": c["file_name"],
            "page": c.get("page"),
            "similarity": round(c["similarity"], 3),
        })
    return sources