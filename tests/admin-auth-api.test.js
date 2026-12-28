// No database connection; repository doubles only.
process.env.NODE_ENV = "test"; // Secure cookies are not sent over plain HTTP.
process.env.JWT_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
const { test, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");
const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const { AppDataSource: db } = require("../src/data-source");
const { User } = require("../src/entities/user.entity");
const { SystemUser } = require("../src/entities/system-user.entity");
const { UserSession } = require("../src/entities/user-session.entity");
const { RBACService } = require("../src/services/rbac.service");
const { generateAccessToken, generateRefreshToken } = require("../src/utils/jwt");

const users = new Map(), systemUsers = new Map(), sessions = new Map();
const compare = {
  moreThan: (a, b) => a > b,
  lessThanOrEqual: (a, b) => a <= b,
};
const matches = (row, where) => Object.entries(where).every(([k, v]) =>
  v?.["@instanceof"] ? compare[v.type](row[k], v.value) : row[k] === v);
const find = (rows, where) => [...rows.values()].find((r) => matches(r, where)) ?? null;
const userRepo = {
  findOne: async ({ where }) => find(users, where),
  update: async (where, changes) => {
    const row = find(users, typeof where === "string" ? { id: where } : where);
    if (row) Object.assign(row, changes);
    return { affected: row ? 1 : 0 };
  },
};
const systemRepo = {
  findOne: async ({ where }) => find(systemUsers, where),
  createQueryBuilder: () => {
    let identifier;
    const qb = {
      addSelect: () => qb,
      leftJoinAndSelect: () => qb,
      where: (_sql, params) => { identifier = params.identifier; return qb; },
      getOne: async () =>
        [...systemUsers.values()].find((u) => [u.email, u.username].includes(identifier)) ?? null,
    };
    return qb;
  },
};
const sessionRepo = {
  create: (row) => row,
  save: async (row) => {
    const saved = { id: randomUUID(), ...row };
    sessions.set(saved.id, saved);
    return saved;
  },
  existsBy: async (where) => Boolean(find(sessions, where)),
  update: async (where, changes) => {
    const row = find(sessions, where);
    if (row) Object.assign(row, changes);
    return { affected: row ? 1 : 0 };
  },
  delete: async (where) => {
    for (const [id, row] of sessions) if (matches(row, where)) sessions.delete(id);
  },
};
const originalRepo = db.getRepository;
const originalRoles = RBACService.getUserRoles, originalPermissions = RBACService.getUserPermissions;
db.getRepository = (entity) =>
  entity === User ? userRepo : entity === SystemUser ? systemRepo
    : entity === UserSession ? sessionRepo : originalRepo.call(db, entity);
RBACService.getUserRoles = async () => [];
RBACService.getUserPermissions = async () => [];
// Modules read their repositories on load, so force a load with the doubles.
for (const path of [
  "../src/middlewares/auth.middleware",
  "../src/controllers/auth.controller",
  "../src/controllers/admin-auth.controller",
  "../src/routes/auth.routes",
  "../src/routes/admin-auth.routes",
]) delete require.cache[require.resolve(path)];
const { authenticate } = require("../src/middlewares/auth.middleware");
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/auth", require("../src/routes/auth.routes").default);
app.use("/api/admin/auth", require("../src/routes/admin-auth.routes").default);
app.get("/whoami", authenticate, (req, res) => res.json({ id: req.user.id }));

const password = "correct-password";
let hash;
const addUser = (name, userRole) => {
  const user = Object.assign(new User(), {
    id: randomUUID(), username: name, email: `${name}@example.test`, userRole, password: hash,
  });
  users.set(user.id, user);
  return user;
};
const login = (client, email, path = "/api/admin/auth/login", pw = password) =>
  client.post(path).send({ email, password: pw });
const cookieNames = (res) => (res.headers["set-cookie"] ?? []).map((c) => c.split("=")[0]).sort();
const sessionsOf = (user) => [...sessions.values()].filter((s) => s.userId === user.id);
const addSession = (user, scope) => {
  const session = { id: randomUUID(), userId: user.id, scope, expiresAt: new Date(Date.now() + 60000) };
  sessions.set(session.id, session);
  return session;
};
let admin, customer;

before(async () => { hash = await bcrypt.hash(password, 4); });
beforeEach(() => {
  users.clear(); systemUsers.clear(); sessions.clear();
  admin = addUser("root", "su");
  customer = addUser("shopper", "customer");
});
after(() => {
  db.getRepository = originalRepo;
  RBACService.getUserRoles = originalRoles;
  RBACService.getUserPermissions = originalPermissions;
});

test("su logs in by email or username and gets only admin cookies", async () => {
  for (const identifier of ["ROOT@example.test", "root"]) {
    const res = await login(request(app), identifier);
    assert.equal(res.status, 200);
    assert.deepEqual(cookieNames(res), ["adminAccessToken", "adminRefreshToken"]);
    assert(res.headers["set-cookie"].every((c) => /HttpOnly/i.test(c)));
    assert.equal(res.body.userRole, "su");
    assert.equal(res.body.password, undefined);
    assert.equal(res.body.refreshToken, undefined);
  }
});

test("every other account and bad input gets the same 401 without cookies", async () => {
  addUser("trader", "wholesaler");
  addUser("manager", "admin");
  const system = Object.assign(new SystemUser(), {
    id: randomUUID(), username: "staff", email: "staff@example.test", password: hash, isActive: true,
  });
  systemUsers.set(system.id, system);
  const attempts = [
    ...["shopper", "trader", "manager", "staff", "missing"].map((u) => ({ email: `${u}@example.test`, password })),
    { email: admin.email, password: "wrong" },
    {},
  ];
  for (const body of attempts) {
    const res = await request(app).post("/api/admin/auth/login").send(body);
    assert.equal(res.status, 401, JSON.stringify(body));
    assert.deepEqual(res.body, { message: "Invalid credentials" });
    assert.deepEqual(cookieNames(res), []);
  }
});

test("system users are disabled: no store login and existing tokens are rejected", async () => {
  const system = Object.assign(new SystemUser(), {
    id: randomUUID(), username: "staff", email: "staff@example.test", password: hash, isActive: true,
  });
  systemUsers.set(system.id, system);
  for (const identifier of [system.email, system.username]) {
    const res = await login(request(app), identifier, "/api/auth/login");
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { message: "Invalid credentials" });
    assert.deepEqual(cookieNames(res), []);
  }

  const payload = {
    userId: system.id, email: system.email, accountType: "system-user", scope: "store",
    sid: addSession(system, "store").id,
  };
  const access = `accessToken=${generateAccessToken(payload)}`;
  const refresh = `refreshToken=${generateRefreshToken(payload)}`;
  await request(app).get("/whoami").set("Cookie", access).expect(401);
  await request(app).get("/whoami").set("Cookie", refresh).expect(401);
  await request(app).post("/api/auth/refresh-token").set("Cookie", refresh).expect(401);
});

test("store and admin sessions coexist, and admin logout leaves the store session", async () => {
  const browser = request.agent(app);
  await login(browser, customer.email, "/api/auth/login").expect(200);
  await login(browser, admin.email).expect(200);
  assert.equal((await browser.get("/whoami")).body.id, customer.id);
  assert.equal((await browser.get("/whoami").set("X-Client", "admin")).body.id, admin.id);
  assert.equal((await browser.get("/api/auth/me").set("X-Client", "admin")).body.user.id, admin.id);

  const out = await browser.post("/api/admin/auth/logout").expect(200);
  assert.deepEqual(cookieNames(out), ["adminAccessToken", "adminRefreshToken"]);
  assert.equal(sessionsOf(admin).length, 0);
  assert.equal(sessionsOf(customer).length, 1);
  await browser.get("/whoami").set("X-Client", "admin").expect(401);
  assert.equal((await browser.get("/whoami")).body.id, customer.id);
});

test("tokens are rejected on the other side and without a live session", async () => {
  const store = addSession(admin, "store"), adminSession = addSession(admin, "admin");
  const payload = (scope, sid) => ({ userId: admin.id, email: admin.email, accountType: "user", scope, sid });
  const get = (cookie, client) => {
    const req = request(app).get("/whoami").set("Cookie", cookie);
    return client ? req.set("X-Client", client) : req;
  };
  const access = (...args) => generateAccessToken(payload(...args));
  const refresh = (...args) => generateRefreshToken(payload(...args));
  await get(`accessToken=${access("store", store.id)}`).expect(200);
  await get(`accessToken=${access(undefined, store.id)}`).expect(200); // No scope means store.
  await get(`adminAccessToken=${access("admin", adminSession.id)}`, "admin").expect(200);

  await get(`adminAccessToken=${access("store", store.id)}`, "admin").expect(401);
  await get(`accessToken=${access("admin", adminSession.id)}`).expect(401);
  await get(`adminAccessToken=${access("admin", store.id)}`, "admin").expect(401);
  await get(`accessToken=${access("store")}`).expect(401);
  await get(`accessToken=${access("store", randomUUID())}`).expect(401);

  await get(`adminRefreshToken=${refresh("store", store.id)}`, "admin").expect(401);
  await get(`refreshToken=${refresh("admin", adminSession.id)}`).expect(401);
  await request(app).post("/api/admin/auth/refresh-token")
    .set("Cookie", `adminRefreshToken=${refresh("store", store.id)}`).expect(401);
  await request(app).post("/api/auth/refresh-token")
    .set("Cookie", `refreshToken=${refresh("admin", adminSession.id)}`).expect(401);
});

test("refresh renews only admin cookies and needs a live session", async () => {
  const call = (token) => {
    const req = request(app).post("/api/admin/auth/refresh-token");
    return token ? req.set("Cookie", `adminRefreshToken=${token}`) : req;
  };
  const signIn = async () => {
    const res = await login(request(app), admin.email).expect(200);
    return res.headers["set-cookie"].find((c) => c.startsWith("adminRefreshToken=")).split(/[=;]/)[1];
  };
  await call().expect(401);
  await call("garbage").expect(401);
  const first = await signIn(), second = await signIn();
  assert.equal(sessionsOf(admin).length, 2);
  assert.deepEqual(cookieNames(await call(first).expect(200)), ["adminAccessToken", "adminRefreshToken"]);

  // authenticate also renews when only the refresh cookie is left.
  const renewed = await request(app).get("/whoami").set("X-Client", "admin")
    .set("Cookie", `adminRefreshToken=${first}`).expect(200);
  assert.deepEqual(cookieNames(renewed), ["adminAccessToken", "adminRefreshToken"]);

  // Logging out one session leaves the other one working.
  await request(app).post("/api/admin/auth/logout").set("Cookie", `adminRefreshToken=${first}`).expect(200);
  await call(first).expect(401);
  await call(second).expect(200);

  for (const session of sessions.values()) session.expiresAt = new Date(Date.now() - 1);
  await call(second).expect(401);
});

test("an account that loses su loses its admin session", async () => {
  const browser = request.agent(app);
  await login(browser, admin.email).expect(200);
  await browser.get("/whoami").set("X-Client", "admin").expect(200);
  admin.userRole = "customer";
  await browser.get("/whoami").set("X-Client", "admin").expect(401);
  await browser.post("/api/admin/auth/refresh-token").expect(401);
});
