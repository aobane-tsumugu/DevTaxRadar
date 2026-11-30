import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'

export const csrfToken = randomBytes(24).toString('base64url')

function tokenMatches(candidate: string | undefined): boolean {
  if (!candidate) {
    return false
  }
  const expected = Buffer.from(csrfToken)
  const received = Buffer.from(candidate)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

// Check the wire Host on reads as well as writes. A page whose DNS name now
// resolves to loopback still sends its own hostname.
export function createLoopbackHostGuard(
  port: number,
): (request: FastifyRequest, reply: FastifyReply) => Promise<void> {
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`])
  return async function requireLoopbackHost(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const host = request.headers.host
    if (!host || !allowedHosts.has(host)) {
      await reply.code(403).send({ error: 'host_not_allowed' })
    }
  }
}

export async function protectMutation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') {
    return
  }

  const origin = request.headers.origin
  if (origin !== undefined && origin !== `http://${request.headers.host}`) {
    await reply.code(403).send({ error: 'origin_not_allowed' })
    return
  }

  const candidate = request.headers['x-devtax-csrf']
  if (typeof candidate !== 'string' || !tokenMatches(candidate)) {
    await reply.code(403).send({ error: 'csrf_token_invalid' })
  }
}
