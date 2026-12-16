"""
RAG（backend/rag）のテスト
Supabase・埋め込みモデル・LLM はすべて偽物に差し替えるので、ネット接続なしで動く。
"""
import os

os.environ.setdefault("EMBED_PROVIDER", "local")
os.environ.setdefault("LLM_PROVIDER", "ollama")

from unittest.mock import MagicMock, patch

import pymupdf
import pytest

from rag import chunker, config, embedder, llm, retriever, service
from rag.extractor import create_document_info, read_document


# =========================================================
# 偽物
# =========================================================

class _Vectors(list):
    def tolist(self):
        return list(self)


class FakeLocalModel:
    """e5 の代わり。1文字=1トークンとして数え、固定のベクトルを返す"""
    max_seq_length = 512

    def tokenizer(self, text):
        return {"input_ids": list(range(len(text) + 2))}

    def encode(self, texts, **kwargs):
        return _Vectors([[0.1] * config.EMBED_DIMENSIONS for _ in texts])


class FakeSupabase:
    """table().delete()/insert() と rpc() の呼び出しを記録する"""

    def __init__(self, rpc_rows=None, fail_replace=False, files=None):
        self.inserted = []
        self.deleted = []
        self.rpc_rows = rpc_rows or []
        self.files = files or []          # bot_pdf の行（ボットの資料の一覧）
        self.rpc_calls = []
        self.fail_replace = fail_replace

    def table(self, name):
        sb = self
        query = MagicMock()

        def delete():
            q = MagicMock()
            q.eq.side_effect = lambda col, val: (
                sb.deleted.append((name, col, val)) or MagicMock()
            )
            return q

        def insert(rows):
            sb.inserted.extend(rows)

        query.delete.side_effect = delete
        query.insert.side_effect = insert
        if name == "bot_pdf":
            query.select.return_value.eq.return_value.execute.return_value.data = sb.files
        return query

    def rpc(self, fn, params):
        self.rpc_called = (fn, params)
        self.rpc_calls.append((fn, params))
        if fn == "replace_pdf_chunks":
            if self.fail_replace:
                raise RuntimeError("replace failed")
            # DB 関数と同じく、古いチャンクを消してから新しいチャンクを保存する
            self.deleted.append(("bot_chunk", "pdf_id", params["p_pdf_id"]))
            self.inserted.extend(params["p_rows"])
            return MagicMock()
        rows = self.rpc_rows
        # 検索関数と同じく、p_pdf_id があればその資料のチャンクだけを返す
        if params.get("p_pdf_id"):
            rows = [r for r in rows if r["pdf_id"] == params["p_pdf_id"]]
        res = MagicMock()
        res.execute.return_value.data = [dict(r) for r in rows]
        return res

@pytest.fixture(autouse=True)
def fake_model():
    embedder.set_local_model_for_test(FakeLocalModel())
    yield
    embedder.set_local_model_for_test(None)


def _make_pdf(path, pages):
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        page.insert_text((72, 72), text, fontsize=11)
    doc.save(path)
    doc.close()


# =========================================================
# chunker
# =========================================================

def test_split_text_respects_max_and_overlaps():
    text = "\n".join(f"これはテスト用の文章その{i}です。" * 3 for i in range(80))
    chunks = chunker.split_text(text)

    assert len(chunks) > 1
    assert all(len(c) <= chunker.CHUNK_MAX for c in chunks)
    # 隣り合うチャンクは末尾の文を共有する（オーバーラップ）
    assert chunks[0].split("\n")[-1] in chunks[1]


def test_split_text_long_line_is_cut():
    text = "".join(f"{i:04d}" for i in range(500))   # 句読点のない2000文字
    chunks = chunker.split_text(text)
    assert len(chunks) == 3
    assert all(len(c) <= chunker.CHUNK_MAX for c in chunks)
    assert chunks[0][-chunker.OVERLAP:] == chunks[1][:chunker.OVERLAP]
    assert chunks[-1].endswith("0499")


def test_split_text_empty():
    assert chunker.split_text("") == []
    assert chunker.split_text("\n\n  \n") == []

def test_split_text_overlaps_after_long_line():
    """長い1文を分けたあとも、次のチャンクと重なりがあること"""
    long_line = "".join(f"{i:04d}" for i in range(500)) + "。"   # 2001文字の1文
    text = long_line + "\n" + "続きの文章です。" * 40
    chunks = chunker.split_text(text)
    pieces = chunker.split_long(long_line)
    after = chunks[len(pieces)]
    assert after.startswith(pieces[-1][-chunker.OVERLAP:])
    assert all(len(c) <= chunker.CHUNK_MAX for c in chunks)

def test_split_sentences_keeps_numbered_items_and_abbreviations():
    assert chunker.split_sentences("1. 電源を入れる") == ["1. 電源を入れる"]
    assert chunker.split_sentences("Set No. 5 to on") == ["Set No. 5 to on"]
    assert chunker.split_sentences("Use v1.2 here") == ["Use v1.2 here"]
    assert chunker.split_sentences("It works. Then stop.") == ["It works.", "Then stop."]


def test_japanese_wrapped_lines_join_without_space():
    assert chunker.split_text("これは折り返された\n行の例です。") == ["これは折り返された行の例です。"]
    assert chunker.split_text("This line is\nwrapped.") == ["This line is wrapped."]


def test_list_items_stay_separate():
    chunks = chunker.split_text("注意事項\n・水に濡らさない\n・分解しない")
    assert chunks == ["注意事項\n・水に濡らさない\n・分解しない"]


# =========================================================
# extractor
# =========================================================

def test_read_document_pdf_returns_int_pages(tmp_path):
    path = tmp_path / "manual.pdf"
    _make_pdf(path, ["Page one body text here.", "Page two body text here."])

    pages = read_document(str(path), "manual.pdf")

    assert [p for _, p in pages] == [1, 2]
    assert "Page one" in pages[0][0]


def test_read_document_txt_has_no_page(tmp_path):
    path = tmp_path / "memo.txt"
    path.write_text("これはテキストファイルの本文です。", encoding="cp932")

    assert read_document(str(path), "memo.txt") == [("これはテキストファイルの本文です。", None)]


def test_read_document_rejects_unknown_extension(tmp_path):
    path = tmp_path / "a.docx"
    path.write_bytes(b"x")
    with pytest.raises(ValueError):
        read_document(str(path), "a.docx")


def test_create_document_info(tmp_path):
    path = tmp_path / "manual.pdf"
    _make_pdf(path, ["Model X100 User Guide"])
    pages = read_document(str(path), "manual.pdf")

    info = create_document_info(str(path), "manual.pdf", pages)

    assert "ファイル名: manual.pdf" in info
    assert "Model X100 User Guide" in info


# =========================================================
# embedder
# =========================================================

def test_prepare_chunks_splits_over_token_limit():
    long_chunk = "\n".join(["あ" * 300] * 3)   # 900文字 > 512トークン
    parts = embedder.prepare_chunks([long_chunk, "", "  "])

    assert len(parts) >= 2
    assert all(embedder._count_local_tokens(p) <= 512 for p in parts)


# =========================================================
# service.ingest_pdf
# =========================================================

def test_ingest_pdf_saves_rows_with_page_numbers(tmp_path):
    path = tmp_path / "manual.pdf"
    _make_pdf(path, ["Page one body text here.", "Page two body text here."])
    sb = FakeSupabase()

    with patch.object(service, "get_supabase", return_value=sb):
        result = service.ingest_pdf("bot-1", "pdf-1", path.read_bytes(), "manual.pdf")

    assert result["pages"] == 2
    assert result["chunks"] == len(sb.inserted)
    assert sb.deleted == [("bot_chunk", "pdf_id", "pdf-1")]

    info_rows = [r for r in sb.inserted if r["is_doc_info"]]
    body_rows = [r for r in sb.inserted if not r["is_doc_info"]]
    assert info_rows and all(r["page"] is None for r in info_rows)
    assert [r["page"] for r in body_rows] == [1, 2]

    for i, r in enumerate(sb.inserted):
        assert r["chunk_index"] == i
        assert r["chatbot_id"] == "bot-1"
        assert len(r[config.EMBED_COLUMN]) == config.EMBED_DIMENSIONS
        assert r["embedding_model"] == config.EMBED_MODEL


def test_ingest_pdf_replaces_chunks_in_one_db_call(tmp_path):
    """古いチャンクの削除と新しいチャンクの保存を、DB 関数1回でまとめて行うこと"""
    path = tmp_path / "memo.txt"
    path.write_text("これはテキストファイルの本文です。" * 5, encoding="utf-8")
    sb = FakeSupabase()

    with patch.object(service, "get_supabase", return_value=sb):
        result = service.ingest_pdf("bot-1", "pdf-1", path.read_bytes(), "memo.txt")

    assert [fn for fn, _ in sb.rpc_calls] == ["replace_pdf_chunks"]
    params = sb.rpc_calls[0][1]
    assert params["p_pdf_id"] == "pdf-1"
    assert len(params["p_rows"]) == result["chunks"]


def test_ingest_pdf_does_not_delete_old_chunks_when_save_fails(tmp_path):
    """保存に失敗しても、Python 側で古いチャンクを消さないこと（DB 関数の中で取り消されて残る）"""
    path = tmp_path / "memo.txt"
    path.write_text("これはテキストファイルの本文です。" * 5, encoding="utf-8")
    sb = FakeSupabase(fail_replace=True)

    with patch.object(service, "get_supabase", return_value=sb):
        with pytest.raises(RuntimeError):
            service.ingest_pdf("bot-1", "pdf-1", path.read_bytes(), "memo.txt")

    assert sb.deleted == []

def test_ingest_pdf_rejects_bad_pdf():
    with patch.object(service, "get_supabase", return_value=FakeSupabase()):
        with pytest.raises(ValueError):
            service.ingest_pdf("bot-1", "pdf-1", b"not a pdf", "broken.pdf")


# =========================================================
# retriever
# =========================================================

def _row(chunk_id, file_name, content, similarity, page=1, is_doc_info=False):
    return {
        "chunk_id": chunk_id, "pdf_id": f"pdf-{file_name}", "file_name": file_name, "page": page,
        "content": content, "is_doc_info": is_doc_info, "similarity": similarity,
    }


def _files(*names):
    return [{"pdf_id": f"pdf-{name}", "file_name": name} for name in names]


def test_search_prioritizes_doc_info_for_title_questions():
    rows = [
        _row("a", "manual.pdf", "電源の入れ方", 0.90),
        _row("b", "manual.pdf", "文書情報 ファイル名: manual.pdf", 0.80, None, True),
    ]
    sb = FakeSupabase(rpc_rows=rows)
    with patch.object(retriever, "get_supabase", return_value=sb):
        result = retriever.search("bot-1", "この資料の機種名は？")

    assert result[0]["chunk_id"] == "b"
    assert sb.rpc_called[0] == config.MATCH_FUNCTION
    assert sb.rpc_called[1]["p_chatbot_id"] == "bot-1"


def test_search_filters_by_file_name_in_question():
    rows = [
        _row("a", "a.pdf", "内容A", 0.9),
        _row("b", "b.pdf", "内容B", 0.5),
    ]
    sb = FakeSupabase(rpc_rows=rows, files=_files("a.pdf", "b.pdf"))
    with patch.object(retriever, "get_supabase", return_value=sb):
        result = retriever.search("bot-1", "b.pdf について教えて")

    assert [r["chunk_id"] for r in result] == ["b"]
    # 指定した資料だけを検索している
    assert sb.rpc_called[1]["p_pdf_id"] == "pdf-b.pdf"


def test_search_finds_named_file_even_if_others_fill_top_candidates():
    """他の資料のチャンクが上位を埋めていても、質問で指定した資料から探すこと"""
    rows = [_row(f"a{i}", "a.pdf", "内容A", 0.9) for i in range(config.SEARCH_CANDIDATES)]
    rows.append(_row("b", "b.pdf", "内容B", 0.1))
    sb = FakeSupabase(rpc_rows=rows, files=_files("a.pdf", "b.pdf"))
    with patch.object(retriever, "get_supabase", return_value=sb):
        result = retriever.search("bot-1", "b.pdf について教えて")

    assert [r["chunk_id"] for r in result] == ["b"]


def test_search_returns_nothing_when_named_file_has_no_chunks():
    """指定した資料に候補がなければ、他の資料の内容で答えないこと"""
    rows = [_row("a", "a.pdf", "内容A", 0.9)]
    sb = FakeSupabase(rpc_rows=rows, files=_files("a.pdf", "b.pdf"))
    with patch.object(retriever, "get_supabase", return_value=sb):
        assert retriever.search("bot-1", "b.pdf について教えて") == []


def test_search_compares_each_named_file():
    """複数の資料を指定したら、資料ごとに検索して、それぞれの最上位を残すこと"""
    rows = [_row(f"a{i}", "a.pdf", "内容A", 0.9) for i in range(20)]
    rows.append(_row("b", "b.pdf", "内容B", 0.1))
    sb = FakeSupabase(rpc_rows=rows, files=_files("a.pdf", "b.pdf"))
    with patch.object(retriever, "get_supabase", return_value=sb):
        result = retriever.search("bot-1", "a.pdf と b.pdf を比べて")

    assert {c[1]["p_pdf_id"] for c in sb.rpc_calls} == {"pdf-a.pdf", "pdf-b.pdf"}
    assert "b" in [r["chunk_id"] for r in result]


def test_search_prefers_file_named_in_current_question():
    """直前の質問と今回の質問で別の資料を指定したら、今回の資料だけを検索すること"""
    rows = [_row("a", "a.pdf", "内容A", 0.9), _row("b", "b.pdf", "内容B", 0.5)]
    sb = FakeSupabase(rpc_rows=rows, files=_files("a.pdf", "b.pdf"))
    with patch.object(retriever, "get_supabase", return_value=sb):
        result = retriever.search("bot-1", "b.pdfの内容は？", previous="a.pdfについて")

    assert {c[1]["p_pdf_id"] for c in sb.rpc_calls} == {"pdf-b.pdf"}
    assert [r["chunk_id"] for r in result] == ["b"]


def test_search_uses_file_named_in_previous_question_for_follow_up():
    """今回の質問にファイルの指定がなければ、直前の質問の指定を使うこと"""
    rows = [_row("a", "a.pdf", "内容A", 0.5), _row("b", "b.pdf", "内容B", 0.9)]
    sb = FakeSupabase(rpc_rows=rows, files=_files("a.pdf", "b.pdf"))
    with patch.object(retriever, "get_supabase", return_value=sb):
        result = retriever.search("bot-1", "それはいくら？", previous="a.pdfについて")

    assert [r["chunk_id"] for r in result] == ["a"]


@pytest.mark.parametrize("question, expected", [
    ("manual-a.pdfについて", ["manual-a.pdf"]),
    ("a.pdfについて", ["a.pdf"]),
    ("「a.pdf」と manual-a.pdf を比べて", ["a.pdf", "manual-a.pdf"]),
    ("data.pdfについて", []),
])
def test_target_files_does_not_match_part_of_other_name(question, expected):
    """ファイル名が別の名前の一部になっているだけのときは選ばないこと"""
    files = _files("a.pdf", "manual-a.pdf")
    assert [f["file_name"] for f in retriever._target_files(question, files)] == expected


def test_fit_context_skips_too_long_chunk(monkeypatch):
    monkeypatch.setattr(config, "MAX_CONTEXT_CHARS", 100)
    chunks = [_row("a", "a.pdf", "x" * 200, 0.9), _row("b", "a.pdf", "短い", 0.8)]

    assert [c["chunk_id"] for c in retriever.fit_context(chunks)] == ["b"]


def test_to_sources_hides_doc_info_and_dedupes():
    chunks = [
        _row("a", "a.pdf", "x", 0.9, 1),
        _row("b", "a.pdf", "y", 0.8, 1),
        _row("c", "a.pdf", "z", 0.7, None, True),
    ]
    assert retriever.to_sources(chunks) == [{"file_name": "a.pdf", "page": 1, "similarity": 0.9}]


# =========================================================
# service.ask
# =========================================================

def test_ask_without_results_returns_full_shape():
    with patch.object(service, "search", return_value=[]):
        result = service.ask("bot-1", "質問です")

    assert result["answer"] == llm.NO_CONTEXT_ANSWER
    assert result["sources"] == []
    assert "input_tokens" in result and "model" in result


def test_ask_sources_match_context(monkeypatch):
    monkeypatch.setattr(config, "MAX_CONTEXT_CHARS", 60)
    chunks = [_row("a", "a.pdf", "電源ボタンを長押し", 0.9, 3), _row("b", "b.pdf", "x" * 200, 0.8, 5)]
    fake_answer = {"answer": "はい", "input_tokens": 1, "output_tokens": 1}

    with patch.object(service, "search", return_value=chunks), \
            patch.object(service, "generate_answer", return_value=fake_answer) as gen:
        result = service.ask("bot-1", "電源は？")

    context = gen.call_args[0][1]
    assert "a.pdf p.3" in context and "b.pdf" not in context
    assert result["sources"] == [{"file_name": "a.pdf", "page": 3, "similarity": 0.9}]


def test_ask_rejects_empty_and_too_long():
    with pytest.raises(ValueError):
        service.ask("bot-1", "   ")
    with pytest.raises(ValueError):
        service.ask("bot-1", "あ" * (config.MAX_QUESTION_CHARS + 1))


# =========================================================
# llm（Ollama）
# =========================================================

def _response(status, data=None):
    res = MagicMock(status_code=status, text="error")
    res.json.return_value = data or {}
    return res


def test_ollama_retries_once_on_500(monkeypatch):
    monkeypatch.setattr(llm, "LLM_PROVIDER", "ollama")
    monkeypatch.setattr(llm.time, "sleep", lambda s: None)
    ok = _response(200, {"message": {"content": "はい。"}, "prompt_eval_count": 10,
                         "eval_count": 3, "done_reason": "stop"})

    with patch.object(llm.requests, "post", side_effect=[_response(500), ok]) as post:
        result = llm.generate_answer("質問", "資料")

    assert post.call_count == 2
    assert result["answer"] == "はい。"
    assert result["input_tokens"] == 10 and result["incomplete"] is False


def test_ollama_connection_error(monkeypatch):
    monkeypatch.setattr(llm, "LLM_PROVIDER", "ollama")
    with patch.object(llm.requests, "post", side_effect=llm.requests.ConnectionError()):
        with pytest.raises(llm.LLMError):
            llm.generate_answer("質問", "資料")

def test_empty_answer_is_an_error(monkeypatch):
    """空の回答は、回答として返さずにエラーにすること（会話の履歴に保存しないため）"""
    monkeypatch.setattr(llm, "LLM_PROVIDER", "ollama")
    empty = _response(200, {"message": {"content": ""}, "prompt_eval_count": 10,
                            "eval_count": 0, "done_reason": "stop"})

    with patch.object(llm.requests, "post", return_value=empty):
        with pytest.raises(llm.LLMError):
            llm.generate_answer("質問", "資料")

def test_system_prompt_asks_for_short_answer():
    """出力の上限で途中で切れないよう、指示文で回答の長さを伝えていること"""
    assert f"{config.ANSWER_MAX_CHARS}文字以内" in llm.SYSTEM_PROMPT


def test_openai_omits_reasoning_when_empty(monkeypatch):
    monkeypatch.setattr(llm, "LLM_PROVIDER", "openai")
    monkeypatch.setattr(llm, "REASONING_EFFORT", "")
    client = MagicMock()
    client.responses.create.return_value = MagicMock(
        output_text="はい", status="completed",
        usage=MagicMock(input_tokens=100, output_tokens=10),
    )
    with patch.object(llm, "get_client", return_value=client):
        result = llm.generate_answer("質問", "資料")

    assert "reasoning" not in client.responses.create.call_args.kwargs
    assert result["answer"] == "はい" and result["cost_yen"] > 0

def test_save_turn_inserts_question_and_answer_together(monkeypatch):
    """質問と回答を1回の insert で保存し、回答のほうが後の時刻になること"""
    from rag import history
    sb = MagicMock()
    monkeypatch.setattr(history, "get_supabase", lambda: sb)

    history.save_turn("conv-1", "質問", "回答")

    sb.table.assert_called_once_with("messages")
    sb.table.return_value.insert.assert_called_once()
    rows = sb.table.return_value.insert.call_args.args[0]
    assert [r["role"] for r in rows] == ["user", "ai"]
    assert [r["content"] for r in rows] == ["質問", "回答"]
    assert rows[0]["created_at"] < rows[1]["created_at"]
