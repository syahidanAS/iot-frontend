import http from 'node:http'
import https from 'node:https'
import {
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify as verifySignature,
} from 'node:crypto'
import type { H3Event } from 'h3'
import {
  createError,
  deleteCookie,
  getCookie,
  getRequestHost,
  getRequestProtocol,
  setCookie,
} from 'h3'

export const CHALLENGE_COOKIE = 'arz_webauthn_challenge'
export const BINDING_COOKIE = 'arz_webauthn_binding'

export interface ChallengeCookiePayload {
  challenge: string
  rpId: string
  exp: number
}

export interface BindingCookiePayload {
  credId: string
  spki: string
  alg: number
  rpId: string
  createdAt: number
}

export const toBase64Url = (buf: Buffer): string =>
  buf.toString('base64url')

export const fromBase64Url = (input: string): Buffer =>
  Buffer.from(input, 'base64url')

export const sha256 = (data: string | Buffer): Buffer =>
  createHash('sha256').update(data).digest()

export const generateChallenge = (): string =>
  toBase64Url(randomBytes(32))

export const getBiometricConfig = (event: H3Event) => {
  const config = useRuntimeConfig(event)
  const email = String(config.biometricEmail || '').trim()
  const password = String(config.biometricPassword || '')
  const apiBase = String(config.public?.apiBase || '')

  return {
    email,
    password,
    apiBase,
    configured: Boolean(email && password),
  }
}

export const getSigningSecret = (email: string, password: string): Buffer =>
  sha256(`arz-biometric-v1:${email}:${password}`)

export const signPayload = (payload: object, secret: Buffer): string => {
  const body = toBase64Url(Buffer.from(JSON.stringify(payload), 'utf8'))
  const sig = toBase64Url(createHmac('sha256', secret).update(body).digest())
  return `${body}.${sig}`
}

export const verifySignedPayload = <T>(
  raw: string | undefined,
  secret: Buffer
): T | null => {
  if (!raw) return null
  const dotIdx = raw.indexOf('.')
  if (dotIdx <= 0) return null

  const body = raw.slice(0, dotIdx)
  const sig = raw.slice(dotIdx + 1)
  if (!body || !sig) return null

  const expectedSig = createHmac('sha256', secret).update(body).digest()
  let providedSig: Buffer
  try {
    providedSig = fromBase64Url(sig)
  } catch {
    return null
  }

  if (providedSig.length !== expectedSig.length) return null
  if (!timingSafeEqual(providedSig, expectedSig)) return null

  try {
    return JSON.parse(fromBase64Url(body).toString('utf8')) as T
  } catch {
    return null
  }
}

export const getExpectedRpId = (event: H3Event): string => {
  const host = getRequestHost(event, { xForwardedHost: true })
  const hostname = host.split(':')[0]?.trim()
  return hostname || 'localhost'
}

export const isSecureConnection = (event: H3Event): boolean =>
  getRequestProtocol(event, { xForwardedProto: true }) === 'https'

export const setChallengeCookie = (
  event: H3Event,
  payload: ChallengeCookiePayload,
  secret: Buffer
) => {
  setCookie(event, CHALLENGE_COOKIE, signPayload(payload, secret), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureConnection(event),
    path: '/',
    maxAge: 180,
  })
}

export const consumeChallengeCookie = (
  event: H3Event,
  secret: Buffer
): ChallengeCookiePayload | null => {
  const raw = getCookie(event, CHALLENGE_COOKIE)
  deleteCookie(event, CHALLENGE_COOKIE, { path: '/' })
  const parsed = verifySignedPayload<ChallengeCookiePayload>(raw, secret)
  if (!parsed || parsed.exp < Date.now()) return null
  return parsed
}

export const getBindingCookie = (
  event: H3Event,
  secret: Buffer,
  expectedRpId: string
): BindingCookiePayload | null => {
  const raw = getCookie(event, BINDING_COOKIE)
  const parsed = verifySignedPayload<BindingCookiePayload>(raw, secret)
  if (!parsed || parsed.rpId !== expectedRpId) return null
  if (!parsed.credId || !parsed.spki) return null
  return parsed
}

export const setBindingCookie = (
  event: H3Event,
  payload: BindingCookiePayload,
  secret: Buffer
) => {
  setCookie(event, BINDING_COOKIE, signPayload(payload, secret), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureConnection(event),
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
}

export const verifyClientData = (
  clientDataB64: string,
  expectedType: 'webauthn.create' | 'webauthn.get',
  expectedChallenge: string,
  expectedRpId: string
): Buffer => {
  const clientDataBuf = fromBase64Url(clientDataB64)
  let parsed: { type?: string; challenge?: string; origin?: string }

  try {
    parsed = JSON.parse(clientDataBuf.toString('utf8'))
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid WebAuthn clientDataJSON' })
  }

  if (parsed.type !== expectedType) {
    throw createError({ statusCode: 400, statusMessage: 'Unexpected WebAuthn ceremony type' })
  }

  if (parsed.challenge !== expectedChallenge) {
    throw createError({ statusCode: 401, statusMessage: 'Biometric challenge mismatch' })
  }

  if (!parsed.origin) {
    throw createError({ statusCode: 400, statusMessage: 'Missing origin in WebAuthn response' })
  }

  let originHostname: string
  try {
    originHostname = new URL(parsed.origin).hostname
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Malformed origin in WebAuthn response' })
  }

  if (originHostname !== expectedRpId) {
    throw createError({ statusCode: 401, statusMessage: 'Origin mismatch for biometric credential' })
  }

  return clientDataBuf
}

export const verifyAuthenticatorData = (
  authDataB64: string,
  expectedRpId: string
): Buffer => {
  const authDataBuf = fromBase64Url(authDataB64)
  if (authDataBuf.length < 37) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid authenticatorData length' })
  }

  const rpIdHash = authDataBuf.subarray(0, 32)
  const expectedHash = sha256(expectedRpId)
  if (!timingSafeEqual(rpIdHash, expectedHash)) {
    throw createError({ statusCode: 401, statusMessage: 'RP ID hash mismatch' })
  }

  // Bit 0 (0x01): User Present (UP), Bit 2 (0x04): User Verified (UV)
  const flags = authDataBuf[32] ?? 0
  if ((flags & 0x05) !== 0x05) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Device biometric verification was not satisfied',
    })
  }

  return authDataBuf
}

export const verifyAssertionSignature = (
  spkiB64: string,
  authDataBuf: Buffer,
  clientDataBuf: Buffer,
  signatureB64: string
): boolean => {
  try {
    const publicKey = createPublicKey({
      key: fromBase64Url(spkiB64),
      format: 'der',
      type: 'spki',
    })
    const signedData = Buffer.concat([authDataBuf, sha256(clientDataBuf)])
    const signatureBuf = fromBase64Url(signatureB64)
    return verifySignature('sha256', signedData, publicKey, signatureBuf)
  } catch {
    return false
  }
}

const postJsonRequest = async (
  url: string,
  body: Record<string, unknown>,
  forceIpv4 = false
): Promise<{ status: number; text: string }> => {
  const payload = JSON.stringify(body)

  if (!forceIpv4) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: payload,
      signal: AbortSignal.timeout(10_000),
    })

    return {
      status: res.status,
      text: await res.text(),
    }
  }

  return await new Promise((resolve, reject) => {
    const parsedUrl = new URL(url)
    const client = parsedUrl.protocol === 'http:' ? http : https
    const req = client.request(
      parsedUrl,
      {
        method: 'POST',
        family: 4,
        timeout: 10_000,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 500,
            text: Buffer.concat(chunks).toString('utf8'),
          })
        })
      }
    )

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'))
    })
    req.on('error', reject)
    req.write(payload)
    req.end()
  })
}

export const loginBackendWithEnv = async (event: H3Event): Promise<string> => {
  const { email, password, apiBase, configured } = getBiometricConfig(event)

  if (!configured) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Biometric credentials are not configured on the server',
    })
  }

  if (!/^https?:\/\//i.test(apiBase)) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Backend API base URL is not configured',
    })
  }

  const normalizedBase = apiBase.endsWith('/') ? apiBase : `${apiBase}/`
  const loginUrl = new URL('login', normalizedBase).toString()

  let response: { status: number; text: string }
  try {
    response = await postJsonRequest(loginUrl, { email, password }, false)
  } catch (primaryErr: any) {
    try {
      response = await postJsonRequest(loginUrl, { email, password }, true)
    } catch (fallbackErr: any) {
      const errCode =
        fallbackErr?.cause?.code ||
        fallbackErr?.code ||
        primaryErr?.cause?.code ||
        primaryErr?.code
      const errMessage = fallbackErr?.message || primaryErr?.message || 'network error'
      console.error('[biometric-login] Network error:', {
        url: loginUrl,
        code: errCode,
        message: errMessage,
      })
      throw createError({
        statusCode: 502,
        statusMessage: `Unable to reach auth backend (${errCode || errMessage})`,
      })
    }
  }

  let parsed: { token?: string; message?: string } | null = null
  try {
    parsed = response.text ? JSON.parse(response.text) : null
  } catch {
    parsed = null
  }

  if (response.status < 200 || response.status >= 300) {
    console.error('[biometric-login] Backend rejected login:', {
      url: loginUrl,
      status: response.status,
      message: parsed?.message,
    })

    if (response.status === 401 || response.status === 403 || response.status === 422) {
      throw createError({
        statusCode: 401,
        statusMessage: parsed?.message
          ? `Backend rejected credentials: ${parsed.message}`
          : `Backend rejected configured credentials (HTTP ${response.status})`,
      })
    }

    throw createError({
      statusCode: 502,
      statusMessage: `Auth backend error (HTTP ${response.status})`,
    })
  }

  if (!parsed?.token) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Authentication server did not return a session token',
    })
  }

  return parsed.token
}
