const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

// Never use the application's configured database for integration tests.
const url = process.env.AUTH_TEST_DATABASE_URL;
if (!url || !/^postgres(?:ql)?:\/\/[^/]+\/desimore_auth_test(?:\?.*)?$/.test(url))
  throw new Error("Set AUTH_TEST_DATABASE_URL to an isolated desimore_auth_test database");
process.env.DATABASE_URL = url;
process.env.DB_SSL = "false";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "auth-integration-test-only";
process.env.JWT_REFRESH_SECRET = "auth-integration-refresh-only";
process.env.UPLOAD_DIR = ".test-uploads";
process.env.DOWNLOAD_DIR = ".test-downloads";
const { AppDataSource: db } = require("../src/data-source");
const { User } = require("../src/entities/user.entity");
const { Role } = require("../src/entities/role.entity");
const { CustomerGroup } = require("../src/entities/customer-group.entity");
const { UserSession } = require("../src/entities/user-session.entity");
const { RBACService } = require("../src/services/rbac.service");
const { AddUserSessions1793059200000 } = require("../src/migrations/1793059200000-AddUserSessions");
// No emails are sent; the reset code is captured instead.
const mailer = require("../src/utils/email");
let sentOtp;
mailer.sendPasswordResetOtp = async (_to, otp) => { sentOtp = otp; };
const app = require("../src/app").default;

const password = "correct-password";
const LOGIN = "/api/auth/login", ADMIN_LOGIN = "/api/admin/auth/login";
let counter = 0;
const addUser = async (userRole = "customer") => {
  const n = ++counter;
  const user = Object.assign(new User(), {
    firstname: "Test", lastname: "User", username: "user" + n,
    email: `user${n}@example.test`, phone: "+1415555" + (1000 + n), userRole,
  });
  user.setPassword(password);
  return db.getRepository(User).save(user);
};
const login = (client, body, path = LOGIN) => client.post(path).send({ password, ...body });
const signIn = async (user, path = LOGIN) => {
  const browser = request.agent(app);
  const res = await login(browser, { email: user.email }, path);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  browser.cookies = res.headers["set-cookie"].map((c) => c.split(";")[0]);
  return browser;
};
const me = (client) => client.get("/api/auth/me");
const sessionCount = (user) => db.getRepository(UserSession).countBy({ userId: user.id });
const reset = (body) => request(app).post("/api/auth/reset-password").send(body);
const requestCode = async (user) => {
  await request(app).post("/api/auth/request-password-reset").send({ email: user.email }).expect(200);
  return sentOtp;
};

before(async () => {
  await db.initialize();
  await db.dropDatabase();
  await db.synchronize();
  // Rebuild this change through its migration, so the tests run on that schema.
  const runner = db.createQueryRunner();
  const migration = new AddUserSessions1793059200000();
  await migration.down(runner);
  await migration.up(runner);
  await runner.release();
  await db.getRepository(CustomerGroup).save([
    { name: "Customer", sortOrder: 0 }, { name: "Wholesaler", sortOrder: 1 },
  ]);
  await db.getRepository(Role).save([{ name: "admin" }, { name: "wholesaler" }]);
});
after(async () => { if (db.isInitialized) await db.destroy(); });

test("the migration matches the entities", async () => {
  const pending = (await db.driver.createSchemaBuilder().log()).upQueries
    .map((q) => q.query).filter((q) => /user_sessions|resetPasswordOtpAttempts/.test(q));
  assert.deepEqual(pending, []);
});

test("login is blocked after 5 failures, across store, admin, email and username", async () => {
  const user = await addUser("su"), other = await addUser("su");
  const attempts = [
    [{ email: user.email }, LOGIN], [{ username: user.username }, LOGIN],
    [{ email: user.email.toUpperCase() }, ADMIN_LOGIN], [{ email: user.username }, ADMIN_LOGIN],
    [{ email: user.email }, LOGIN],
  ];
  for (const [body, path] of attempts)
    assert.equal((await login(request(app), { ...body, password: "wrong" }, path)).status, 401);
  for (const path of [LOGIN, ADMIN_LOGIN]) {
    const res = await login(request(app), { email: user.email }, path);
    assert.equal(res.status, 429);
    assert.match(res.body.message, /Too many login attempts/);
    assert.equal(res.headers["set-cookie"], undefined);
  }
  assert.equal((await login(request(app), { email: other.email })).status, 200);
});

test("successful logins do not count, and an unknown account is limited the same way", async () => {
  const user = await addUser();
  for (let i = 0; i < 8; i++)
    assert.equal((await login(request(app), { email: user.email })).status, 200);
  const statuses = [];
  for (let i = 0; i < 6; i++)
    statuses.push((await login(request(app), { email: "nobody@example.test" })).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429]);
});

test("parallel wrong passwords cannot get past the limit", async () => {
  const user = await addUser();
  const results = await Promise.all(Array.from({ length: 12 }, () =>
    login(request(app), { email: user.email, password: "wrong" })));
  assert.equal(results.filter((r) => r.status === 401).length, 5);
});

test("login without a body or with an empty one returns 401", async () => {
  for (const path of [LOGIN, ADMIN_LOGIN]) {
    assert.equal((await request(app).post(path)).status, 401);
    assert.equal((await request(app).post(path).send({})).status, 401);
  }
});

test("several devices and an admin session work side by side; logout ends only one", async () => {
  const user = await addUser("su");
  const phone = await signIn(user), laptop = await signIn(user), panel = await signIn(user, ADMIN_LOGIN);
  assert.equal(await sessionCount(user), 3);
  await phone.post("/api/auth/refresh-token").expect(200);
  await phone.post("/api/auth/logout").expect(200);

  await me(laptop).expect(200);
  await laptop.post("/api/auth/refresh-token").expect(200);
  await me(panel).set("X-Client", "admin").expect(200);
  await panel.post("/api/admin/auth/refresh-token").expect(200);
  // Copied tokens stop working as soon as their session is logged out.
  for (const cookie of phone.cookies)
    await me(request(app)).set("Cookie", cookie).expect(401);
});

test("logout clears cookies even with a damaged or missing refresh token", async () => {
  const user = await addUser();
  const browser = await signIn(user);
  const access = browser.cookies.find((c) => c.startsWith("accessToken="));
  const res = await request(app).post("/api/auth/logout").set("Cookie", access + "; refreshToken=garbage");
  assert.equal(res.status, 200);
  assert.equal(res.headers["set-cookie"].length, 2);
  assert.equal(await sessionCount(user), 0);
  await me(request(app)).set("Cookie", access).expect(401);
  await request(app).post("/api/auth/logout").expect(200);
});

test("refresh returns 401 for bad tokens and never exposes tokens", async () => {
  const refresh = (cookie) => {
    const req = request(app).post("/api/auth/refresh-token");
    return cookie ? req.set("Cookie", cookie) : req;
  };
  assert.equal((await refresh()).status, 401);
  assert.equal((await refresh("refreshToken=garbage")).status, 401);
  const browser = await signIn(await addUser());
  const res = await browser.post("/api/auth/refresh-token");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { message: "Session refreshed" });
  assert.equal(res.headers["set-cookie"].length, 2);
});

test("simultaneous requests can all renew from one refresh cookie", async () => {
  const user = await addUser();
  const cookie = (await signIn(user)).cookies.find((c) => c.startsWith("refreshToken="));
  const results = await Promise.all(Array.from({ length: 8 }, () => me(request(app)).set("Cookie", cookie)));
  assert.deepEqual(results.map((r) => r.status), Array(8).fill(200));
  assert.equal(await sessionCount(user), 1);
});

test("a reset code dies after 5 wrong guesses, including parallel ones", async () => {
  const user = await addUser();
  const newPassword = "brand-new-password";
  let code = await requestCode(user);
  const wrong = code === "123456" ? "654321" : "123456";
  await Promise.all(Array.from({ length: 10 }, () => reset({ email: user.email, otp: wrong, newPassword })));
  const res = await reset({ email: user.email, otp: code, newPassword });
  assert.equal(res.status, 400);
  assert.equal(res.body.message, "Invalid or expired OTP");

  // A new code starts a new count.
  code = await requestCode(user);
  await reset({ email: user.email, otp: wrong, newPassword }).expect(400);
  await reset({ email: user.email, otp: code, newPassword }).expect(200);
  await reset({ email: user.email, otp: code, newPassword }).expect(400);
});

test("reset needs a valid password, keeps the code when it is not, and signs out everywhere", async () => {
  const user = await addUser();
  const browser = await signIn(user);
  const code = await requestCode(user);
  for (const newPassword of [undefined, "", "1234567", "x".repeat(101), 12345678])
    for (let i = 0; i < 2; i++)
      assert.equal((await reset({ email: user.email, otp: code, newPassword })).status, 400);
  await me(browser).expect(200);

  await reset({ email: user.email, otp: code, newPassword: "brand-new-password" }).expect(200);
  await me(browser).expect(401);
  assert.equal((await login(request(app), { email: user.email })).status, 401);
  assert.equal((await login(request(app), { email: user.email, password: "brand-new-password" })).status, 200);
});

test("reset does not reveal whether an email exists, and requests are limited", async () => {
  const user = await addUser();
  await requestCode(user);
  const body = { otp: "000000", newPassword: "brand-new-password" };
  const known = await reset({ ...body, email: user.email });
  const unknown = await reset({ ...body, email: "nobody@example.test" });
  assert.equal(unknown.status, known.status);
  assert.deepEqual(unknown.body, known.body);

  const statuses = [];
  for (let i = 0; i < 5; i++)
    statuses.push((await request(app).post("/api/auth/request-password-reset").send({ email: user.email })).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 429]);
});

test("registration validates every field for customers and wholesalers", async () => {
  const admin = await signIn(await addUser("su"), ADMIN_LOGIN);
  const send = {
    customer: (body) => request(app).post("/api/auth/register").send(body),
    wholesaler: (body) => admin.post("/api/auth/register/wholesaler").set("X-Client", "admin").send(body),
  };
  const phones = { customer: ["(212) 555-0142", "+91 98337 29922"], wholesaler: ["+12125550143", "+442079460958"] };
  for (const [role, register] of Object.entries(send)) {
    const valid = {
      username: "New_" + role, firstname: " A ", lastname: "B",
      email: `New.${role}@Example.test`, phone: phones[role][0], password: "12345678",
    };
    const invalid = [
      ...Object.keys(valid).map((key) => ({ [key]: undefined })),
      { username: "a b" }, { firstname: "  " }, { email: "notanemail" }, { phone: "zz" },
      { password: "1" }, { password: "1234567" }, { email: { a: 1 } },
    ];
    for (const change of invalid) {
      const res = await register({ ...valid, ...change });
      assert.equal(res.status, 400, JSON.stringify(change));
      assert.equal(typeof res.body.message, "string");
    }
    assert.equal((await register()).status, 400);

    const res = await register(valid);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.email, `new.${role}@example.test`);
    assert.equal(res.body.firstname, "A");
    assert.equal(res.body.userRole, role);
    for (const key of ["password", "refreshToken", "resetPasswordOtpAttempts"])
      assert.equal(key in res.body, false, key);
    assert.equal((await register({ ...valid, username: "x_" + role, phone: phones[role][1] })).status, 400); // Email in use.
    assert.equal((await register({
      ...valid, username: "x_" + role, email: `x.${role}@example.test`, phone: phones[role][1],
    })).status, 201);
  }
});

test("an admin changing a customer's password signs that customer out", async () => {
  const admin = await signIn(await addUser("su"), ADMIN_LOGIN);
  const customer = await addUser();
  const browser = await signIn(customer);
  const edit = (body) => admin.put("/api/auth/users/" + customer.id).set("X-Client", "admin").send(body);
  await edit({ firstname: "Renamed" }).expect(200);
  await me(browser).expect(200);
  await edit({ password: "changed-by-admin" }).expect(200);
  await me(browser).expect(401);
});

test("assigning a role keeps su, so a seeded admin can log in to the admin panel", async () => {
  const user = await addUser("su"), customer = await addUser();
  const role = await RBACService.getRoleByName("admin");
  await RBACService.assignRoleToUser(user.id, role.id);
  await RBACService.assignRoleToUser(customer.id, role.id);
  await signIn(user, ADMIN_LOGIN);
  assert.equal((await db.getRepository(User).findOneBy({ id: customer.id })).userRole, "admin");
});
