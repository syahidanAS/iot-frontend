import { BINDING_COOKIE, CHALLENGE_COOKIE } from '../../../utils/biometric'

export default defineEventHandler((event) => {
  deleteCookie(event, BINDING_COOKIE, { path: '/' })
  deleteCookie(event, CHALLENGE_COOKIE, { path: '/' })
  return { ok: true }
})
