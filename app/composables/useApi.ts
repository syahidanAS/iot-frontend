export interface AuthUser {
  id?: number | string
  name?: string
  email?: string
}

export const useAuthUser = () =>
  useState<AuthUser | null>('auth-user', () => null)

export const useApi = () => {
  const config = useRuntimeConfig()
  const token = useCookie<string | null>('token', {
    sameSite: 'lax',
    path: '/',
  })
  const authUser = useAuthUser()

  return $fetch.create({
    baseURL: config.public.apiBase,

    onRequest({ options }) {
      if (token.value) {
        const headers = new Headers(options.headers as HeadersInit | undefined)
        headers.set('Authorization', `Bearer ${token.value}`)
        options.headers = headers
      }
    },

    async onResponseError({ response }) {
      if (response.status === 401) {
        token.value = null
        authUser.value = null

        if (import.meta.client) {
          localStorage.removeItem('token')
        }

        const route = useRoute()
        if (route.path !== '/login') {
          await navigateTo('/login')
        }
      }
    },
  })
}
