import re

# ユーザーIDのルール: 英数字と _ で3〜20文字(先頭は英数字)。
# 新規登録とプロフィールAPIで判定がずれないよう、どちらもこのファイルのものを使う
USER_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_]{2,19}$")


def valid_user_id(user_id):
    return isinstance(user_id, str) and USER_ID_PATTERN.fullmatch(user_id) is not None
