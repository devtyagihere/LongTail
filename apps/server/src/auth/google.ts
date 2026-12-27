import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs';

export interface GoogleIdentity {
  sub: string;
  name?: string;
}

export type GoogleVerifier = (credential: string) => Promise<GoogleIdentity>;

/** Verifies an ID token from Google Identity Services. `keys` is replaceable for tests. */
export function googleVerifier(
  clientId: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(GOOGLE_CERTS)),
): GoogleVerifier {
  return async (credential) => {
    const { payload } = await jwtVerify(credential, keys, {
      audience: clientId,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      algorithms: ['RS256'],
    });
    if (!payload.sub) throw new Error('Token has no subject');
    return { sub: payload.sub, name: typeof payload.name === 'string' ? payload.name : undefined };
  };
}
