// Signs a user in for database-backed tests: stores a session and returns its
// access cookie. Require it only after the test has set its environment.
const { AppDataSource } = require("../../src/data-source");
const { UserSession } = require("../../src/entities/user-session.entity");
const { generateAccessToken } = require("../../src/utils/jwt");

const cookieFor = (scope, name) => async (user) => {
  const session = await AppDataSource.getRepository(UserSession).save({
    userId: user.id,
    scope,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  const token = generateAccessToken({
    userId: user.id, email: user.email, sid: session.id, scope,
  });
  return name + "=" + token;
};

exports.storeCookie = cookieFor("store", "accessToken");
// Only read on requests that also send "X-Client: admin".
exports.adminPanelCookie = cookieFor("admin", "adminAccessToken");
