<!--
  チャット画面用のレイアウト。フッターを出さず、ヘッダーの下を画面の高さいっぱいに使う。
  ページ全体はスクロールさせず、メッセージの一覧(CommonChatLog)の中だけをスクロールさせる。
-->
<template>
  <div class="flex h-dvh flex-col">
    <CommonAppHeader />

    <main class="flex min-h-0 flex-1 flex-col">
      <slot />
    </main>
  </div>
</template>
