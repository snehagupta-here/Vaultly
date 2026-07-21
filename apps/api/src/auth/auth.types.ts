export interface AccessTokenPayload { sub: string; email: string; sessionId: string; }
export interface RefreshTokenPayload { sub: string; sessionId: string; }
export interface AuthenticatedUser { userId: string; email: string; sessionId: string; }
