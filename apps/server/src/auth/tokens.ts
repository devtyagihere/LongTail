import { jwtVerify, SignJWT } from 'jose';

const ISSUER = 'longtail';

/** Signed session tokens. The token is the only proof of who a guest is. */
export function createTokens(secret: string) {
  const key = new TextEncoder().encode(secret);
  return {
    sign: (userId: string) =>
      new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(userId)
        .setIssuer(ISSUER)
        .setIssuedAt()
        .setExpirationTime('180d')
        .sign(key),
    async verify(token: unknown): Promise<string | null> {
      if (typeof token !== 'string' || token.length > 2000) return null;
      try {
        const { payload } = await jwtVerify(token, key, { issuer: ISSUER, algorithms: ['HS256'] });
        return payload.sub ?? null;
      } catch {
        return null;
      }
    },
  };
}

export type Tokens = ReturnType<typeof createTokens>;
