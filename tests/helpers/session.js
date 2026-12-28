// Signs a user in for database-backed tests: stores a session and returns its
// store access cookie. Require it only after the test has set its environment.
const { AppDataSource } = require("../../src/data-source");
const { UserSession } = require("../../src/entities/user-session.entity");
const { generateAccessToken } = require("../../src/utils/jwt");

exports.storeCookie = async (user) => {
  const session = await AppDataSource.getRepository(UserSession).save({
    userId: user.id,
    scope: "store",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  return (
    "accessToken=" +
    generateAccessToken({ userId: user.id, email: user.email, sid: session.id })
  );
};
