// Admin session helpers. Uses Web Crypto only so it runs in both the Edge
// middleware and Node route handlers.

export const ADMIN_COOKIE = 'admin_session'
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30

const encoder = new TextEncoder()

const toHex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

const getSecret = () => {
  const password = process.env.ADMIN_PASSWORD
  return password && password.length > 0 ? password : null
}

const sign = async (payload: string, secret: string) => {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`admin-session:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)))
}

// Constant-time comparison to avoid leaking how many characters matched.
export const safeEqual = (a: string, b: string) => {
  const left = encoder.encode(a)
  const right = encoder.encode(b)
  let diff = left.length ^ right.length
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  return diff === 0
}

export const checkPassword = (candidate: string) => {
  const secret = getSecret()
  return secret !== null && safeEqual(candidate, secret)
}

export const createSessionToken = async () => {
  const secret = getSecret()
  if (!secret) throw new Error('ADMIN_PASSWORD is not configured')
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  const payload = `admin.${expiresAt}`
  return `${payload}.${await sign(payload, secret)}`
}

export const verifySessionToken = async (token: string | undefined) => {
  const secret = getSecret()
  if (!secret || !token) return false
  const lastDot = token.lastIndexOf('.')
  if (lastDot <= 0) return false
  const payload = token.slice(0, lastDot)
  const signature = token.slice(lastDot + 1)
  const [scope, expiresAt, extra] = payload.split('.')
  if (scope !== 'admin' || extra !== undefined || !/^\d+$/.test(expiresAt ?? '')) return false
  if (Number(expiresAt) < Math.floor(Date.now() / 1000)) return false
  return safeEqual(signature, await sign(payload, secret))
}
