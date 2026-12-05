import { createPublicKey } from 'node:crypto'
import {
  consumeChallengeCookie,
  fromBase64Url,
  getBiometricConfig,
  getExpectedRpId,
  getSigningSecret,
  loginBackendWithEnv,
  setBindingCookie,
  verifyAuthenticatorData,
  verifyClientData,
} from '../../../utils/biometric'

interface RegisterBody {
  credentialId?: string
  clientDataJSON?: string
  authenticatorData?: string
  publicKeySpki?: string
  publicKeyAlg?: number
}

export default defineEventHandler(async (event) => {
  const { email, password, configured } = getBiometricConfig(event)
  if (!configured) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Biometric credentials are not configured on the server',
    })
  }

  const body = await readBody<RegisterBody>(event)
  if (
    !body?.credentialId ||
    !body.clientDataJSON ||
    !body.authenticatorData ||
    !body.publicKeySpki
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Incomplete WebAuthn registration payload',
    })
  }

  const secret = getSigningSecret(email, password)
  const expectedRpId = getExpectedRpId(event)
  const challengeState = consumeChallengeCookie(event, secret)

  if (!challengeState || challengeState.rpId !== expectedRpId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Biometric registration session expired. Please try again.',
    })
  }

  verifyClientData(
    body.clientDataJSON,
    'webauthn.create',
    challengeState.challenge,
    expectedRpId
  )

  verifyAuthenticatorData(body.authenticatorData, expectedRpId)

  // Validate SPKI public key format before persisting
  try {
    createPublicKey({
      key: fromBase64Url(body.publicKeySpki),
      format: 'der',
      type: 'spki',
    })
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid public key format from authenticator',
    })
  }

  const token = await loginBackendWithEnv(event)

  setBindingCookie(
    event,
    {
      credId: body.credentialId,
      spki: body.publicKeySpki,
      alg: Number(body.publicKeyAlg || -7),
      rpId: expectedRpId,
      createdAt: Date.now(),
    },
    secret
  )

  return {
    token,
    enrolled: true,
  }
})
