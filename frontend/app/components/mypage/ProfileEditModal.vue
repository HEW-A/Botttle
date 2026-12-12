<!--
  プロフィールの編集(表示名・自己紹介)のモーダル。
  マイページ右上のプロフィールカードの「プロフィールを編集」から開く。
  保存に成功したら saved を出す(表示の書き換えは呼び出し側で行う)。
-->
<template>
  <UModal
    v-model:open="open"
    title="プロフィールを編集"
    description="変えた内容は公開ページにも表示されます。"
    :ui="{ footer: 'justify-end' }"
  >
    <!-- 閉じるボタンの既定のアイコンは外部(Iconify)から取得するため、SVG を直接描く -->
    <template #close>
      <UButton color="neutral" variant="ghost" size="sm" square aria-label="閉じる" class="absolute top-4 right-4">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </UButton>
    </template>

    <template #body>
      <form id="profile-edit-form" class="flex flex-col gap-4" @submit.prevent="save">
        <div class="flex flex-col gap-1.5">
          <label for="profile-username" class="text-xs font-bold text-slate-700">表示名</label>
          <UInput id="profile-username" v-model="draftUsername" class="w-full" :maxlength="MAX_USERNAME_LENGTH" autocomplete="nickname" />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="profile-bio" class="text-xs font-bold text-slate-700">自己紹介</label>
          <UTextarea id="profile-bio" v-model="draftBio" class="w-full" :rows="4" :maxlength="MAX_BIO_LENGTH" />
          <span class="self-end text-xs text-slate-500">{{ draftBio.length }} / {{ MAX_BIO_LENGTH }}</span>
        </div>
        <p v-if="editError" class="text-sm text-red-600" role="alert">{{ editError }}</p>
      </form>
    </template>

    <template #footer>
      <UButton variant="ghost" @click="open = false">キャンセル</UButton>
      <UButton type="submit" form="profile-edit-form" :loading="saving" :disabled="saving">
        {{ saving ? '保存中…' : '保存する' }}
      </UButton>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import type { UserProfile, UserProfileUpdateResult } from '../../../types/user'

// backend/users/routes.py の MAX_USERNAME_LENGTH / MAX_PROFILE_LENGTH と同じ
const MAX_USERNAME_LENGTH = 20
const MAX_BIO_LENGTH = 160

const props = defineProps<{
  profile: Pick<UserProfile, 'user_id' | 'username' | 'developer_profile'>
}>()

const emit = defineEmits<{
  saved: [result: UserProfileUpdateResult]
}>()

const open = defineModel<boolean>('open', { default: false })

const config = useRuntimeConfig()
const authStore = useAuthStore()

const draftUsername = ref('')
const draftBio = ref('')
const editError = ref('')
const saving = ref(false)

// 開くたびに、今のプロフィールの値から入力し直す
watch(open, (value) => {
  if (!value) return
  draftUsername.value = props.profile.username
  draftBio.value = props.profile.developer_profile || ''
  editError.value = ''
})

async function save() {
  if (saving.value) return
  editError.value = ''
  const username = draftUsername.value.trim()
  if (!username) {
    editError.value = '表示名を入力してください'
    return
  }

  saving.value = true
  try {
    const result = await $fetch<UserProfileUpdateResult>(`/api/users/${props.profile.user_id}`, {
      baseURL: config.public.apiBase,
      method: 'PATCH',
      credentials: 'include',
      body: {
        username,
        developer_profile: draftBio.value,
      },
    })
    emit('saved', result)
    // ヘッダーのアカウントのボタンなど、ログイン情報の表示名も更新する
    await authStore.fetchMe()
    open.value = false
  } catch (error) {
    const message = (error as { data?: { error?: string } } | null)?.data?.error
    editError.value = message || 'プロフィールの保存に失敗しました。'
  } finally {
    saving.value = false
  }
}
</script>
