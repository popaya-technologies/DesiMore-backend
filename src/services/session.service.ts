import { Response } from "express";
import { EntityManager, LessThanOrEqual, MoreThan } from "typeorm";
import { AppDataSource } from "../data-source";
import { User } from "../entities/user.entity";
import { UserSession } from "../entities/user-session.entity";
import { COOKIE_NAMES, REFRESH_TOKEN_MAX_AGE_MS, setTokens } from "../utils/helper";
import {
  getTokenScope,
  TokenPayload,
  TokenScope,
  verifyAccessToken,
  verifyRefreshToken,
} from "../utils/jwt";

const sessions = () => AppDataSource.getRepository(UserSession);
const newExpiry = () => new Date(Date.now() + REFRESH_TOKEN_MAX_AGE_MS);

// Payload of a valid token for this scope, or null for anything else.
const readToken = (
  token: unknown,
  scope: TokenScope,
  verify: (token: string) => TokenPayload,
): TokenPayload | null => {
  if (typeof token !== "string" || !token) return null;
  try {
    const payload = verify(token);
    return payload.sid && getTokenScope(payload) === scope ? payload : null;
  } catch {
    return null;
  }
};

export const startSession = async (
  res: Response,
  user: Pick<User, "id" | "email">,
  scope: TokenScope,
): Promise<void> => {
  await sessions().delete({ userId: user.id, expiresAt: LessThanOrEqual(new Date()) });
  const session = await sessions().save(
    sessions().create({ userId: user.id, scope, expiresAt: newExpiry() }),
  );
  setTokens(res, user.id, user.email, "user", scope, session.id);
};

// Issues new cookies for a live session and returns the new access token, or
// null when the user must log in again. The session id stays the same, so
// simultaneous requests can renew without signing each other out.
export const renewSession = async (
  res: Response,
  refreshToken: unknown,
  scope: TokenScope,
): Promise<string | null> => {
  const payload = readToken(refreshToken, scope, verifyRefreshToken);
  if (!payload) return null;

  const user = await AppDataSource.getRepository(User).findOne({
    where: { id: payload.userId },
    select: ["id", "email", "userRole"],
  });
  if (!user || (scope === "admin" && user.userRole !== "su")) return null;

  const { affected } = await sessions().update(
    { id: payload.sid, userId: user.id, scope, expiresAt: MoreThan(new Date()) },
    { expiresAt: newExpiry() },
  );
  if (!affected) return null;

  return setTokens(res, user.id, user.email, "user", scope, payload.sid).accessToken;
};

export const isSessionActive = async (payload: TokenPayload): Promise<boolean> =>
  Boolean(payload.sid) &&
  (await sessions().existsBy({
    id: payload.sid,
    userId: payload.userId,
    scope: getTokenScope(payload),
    expiresAt: MoreThan(new Date()),
  }));

// Ends only the login these cookies belong to. The access token is a fallback
// for when the refresh token is missing or damaged.
export const endSession = async (
  cookies: Record<string, unknown> | undefined,
  scope: TokenScope,
): Promise<void> => {
  const payload =
    readToken(cookies?.[COOKIE_NAMES[scope].refresh], scope, verifyRefreshToken) ??
    readToken(cookies?.[COOKIE_NAMES[scope].access], scope, verifyAccessToken);
  if (payload) await sessions().delete({ id: payload.sid, userId: payload.userId });
};

// Signs a user out everywhere, e.g. after a password change.
export const endAllSessions = async (
  userId: string,
  manager: EntityManager,
): Promise<void> => {
  await manager.getRepository(UserSession).delete({ userId });
};
