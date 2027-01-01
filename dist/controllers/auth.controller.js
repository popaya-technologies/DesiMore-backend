"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthController = void 0;
const data_source_1 = require("../data-source");
const user_entity_1 = require("../entities/user.entity");
const system_user_entity_1 = require("../entities/system-user.entity");
const auth_dto_1 = require("../dto/auth.dto");
const crypto_1 = require("crypto");
const email_1 = require("../utils/email");
const helper_1 = require("../utils/helper");
const rate_limit_middleware_1 = require("../middlewares/rate-limit.middleware");
const session_service_1 = require("../services/session.service");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const rbac_service_1 = require("../services/rbac.service");
const typeorm_1 = require("typeorm");
const customer_group_service_1 = require("../services/customer-group.service");
// Wrong guesses allowed per password reset code.
const MAX_RESET_OTP_ATTEMPTS = 5;
const userRepository = data_source_1.AppDataSource.getRepository(user_entity_1.User);
const systemUserRepository = data_source_1.AppDataSource.getRepository(system_user_entity_1.SystemUser);
const profileSelect = [
    "id",
    "firstname",
    "lastname",
    "fullname",
    "username",
    "email",
    "phone",
    "avatar",
    "userRole",
    "customerGroupId",
    "createdAt",
    "updatedAt",
];
// Accounts the admin "Customers" screen may edit.
const ADMIN_EDITABLE_ROLES = new Set(["user", "customer", "wholesaler"]);
// First readable validation message, without echoing submitted values.
const firstValidationMessage = (errors) => {
    var _a, _b;
    const first = errors[0];
    if (first && (first.value === undefined || first.value === null)) {
        return `${first.property} is required`;
    }
    const constraints = (_a = first === null || first === void 0 ? void 0 : first.constraints) !== null && _a !== void 0 ? _a : {};
    return (_b = Object.values(constraints)[0]) !== null && _b !== void 0 ? _b : "Invalid customer data";
};
// Validated sign-up fields, or an error message for the client.
const readRegistration = (body) => __awaiter(void 0, void 0, void 0, function* () {
    const trimmed = Object.assign({}, (body !== null && body !== void 0 ? body : {}));
    for (const key of ["username", "firstname", "lastname", "email", "phone"]) {
        const value = trimmed[key];
        if (typeof value === "string")
            trimmed[key] = value.trim();
    }
    const dto = (0, class_transformer_1.plainToInstance)(auth_dto_1.RegisterDto, trimmed);
    const errors = yield (0, class_validator_1.validate)(dto, { whitelist: true });
    if (errors.length > 0)
        return { message: firstValidationMessage(errors) };
    dto.username = dto.username.toLowerCase();
    dto.email = dto.email.toLowerCase();
    return { dto };
});
// Case-insensitive duplicate check for username, email and phone.
const findDuplicateField = (fields, excludeId) => __awaiter(void 0, void 0, void 0, function* () {
    const checks = [
        ["username", "Username"],
        ["email", "Email"],
        ["phone", "Phone number"],
    ];
    for (const [key, label] of checks) {
        const value = fields[key];
        if (!value)
            continue;
        const qb = userRepository
            .createQueryBuilder("user")
            .select(["user.id"])
            .where(key === "phone"
            ? "user.phone = :value"
            : `LOWER(user.${key}) = :value`, { value: key === "phone" ? value : value.toLowerCase() });
        if (excludeId)
            qb.andWhere("user.id != :excludeId", { excludeId });
        if (yield qb.getOne())
            return `${label} already in use`;
    }
    return null;
});
exports.AuthController = {
    // Admin Customers screen: create a shopper account (role User or Customer).
    adminCreateCustomer: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            const dto = (0, class_transformer_1.plainToInstance)(auth_dto_1.AdminCreateCustomerDto, (_a = req.body) !== null && _a !== void 0 ? _a : {});
            const errors = yield (0, class_validator_1.validate)(dto, { whitelist: true });
            if (errors.length > 0) {
                res.status(400).json({ message: firstValidationMessage(errors) });
                return;
            }
            const username = dto.username.trim().toLowerCase();
            const email = dto.email.trim().toLowerCase();
            const phone = dto.phone.trim();
            const duplicate = yield findDuplicateField({ username, email, phone });
            if (duplicate) {
                res.status(400).json({ message: duplicate });
                return;
            }
            const user = new user_entity_1.User();
            // Admin-created shoppers are stored as "customer" ("user" is accepted
            // from older clients) and join the "Customer" group.
            user.userRole = "customer";
            user.customerGroupId = yield (0, customer_group_service_1.getDefaultCustomerGroupId)("customer");
            user.avatar = "";
            user.username = username;
            user.firstname = dto.firstname.trim();
            user.lastname = dto.lastname.trim();
            user.email = email;
            user.phone = phone;
            user.setPassword(dto.password);
            yield userRepository.save(user);
            const created = yield userRepository.findOne({
                where: { id: user.id },
                select: profileSelect,
            });
            res.status(201).json({ success: true, data: created });
        }
        catch (error) {
            console.error("Error creating customer:", error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Admin Customers screen: edit a shopper account; never grants staff roles.
    adminUpdateCustomer: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        try {
            const body = Object.assign({}, ((_a = req.body) !== null && _a !== void 0 ? _a : {}));
            // An empty password field in the edit form means "keep the current one".
            if (body.password === "" || body.password === null)
                delete body.password;
            const dto = (0, class_transformer_1.plainToInstance)(auth_dto_1.AdminUpdateCustomerDto, body);
            const errors = yield (0, class_validator_1.validate)(dto, { whitelist: true });
            if (errors.length > 0) {
                res.status(400).json({ message: firstValidationMessage(errors) });
                return;
            }
            const user = yield userRepository.findOne({
                where: { id: String(req.params.id) },
            });
            if (!user) {
                res.status(404).json({ message: "Customer not found" });
                return;
            }
            if (!ADMIN_EDITABLE_ROLES.has(user.userRole)) {
                res
                    .status(403)
                    .json({ message: "Only customer accounts can be edited here" });
                return;
            }
            const username = (_b = dto.username) === null || _b === void 0 ? void 0 : _b.trim().toLowerCase();
            const email = (_c = dto.email) === null || _c === void 0 ? void 0 : _c.trim().toLowerCase();
            const phone = (_d = dto.phone) === null || _d === void 0 ? void 0 : _d.trim();
            const duplicate = yield findDuplicateField({
                username: username !== user.username ? username : undefined,
                email: email !== user.email ? email : undefined,
                phone: phone !== user.phone ? phone : undefined,
            }, user.id);
            if (duplicate) {
                res.status(400).json({ message: duplicate });
                return;
            }
            if (dto.firstname !== undefined)
                user.firstname = dto.firstname.trim();
            if (dto.lastname !== undefined)
                user.lastname = dto.lastname.trim();
            if (username)
                user.username = username;
            if (email)
                user.email = email;
            if (phone)
                user.phone = phone;
            // Wholesalers keep their role; every other shopper is a "customer"
            // (this also upgrades legacy "user" accounts when edited).
            if (user.userRole !== "wholesaler") {
                user.userRole = "customer";
            }
            if (dto.password)
                user.setPassword(dto.password);
            yield data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
                yield manager.getRepository(user_entity_1.User).save(user);
                // A new password signs the customer out everywhere.
                if (dto.password)
                    yield (0, session_service_1.endAllSessions)(user.id, manager);
            }));
            const updated = yield userRepository.findOne({
                where: { id: user.id },
                select: profileSelect,
            });
            res.status(200).json({ success: true, data: updated });
        }
        catch (error) {
            console.error("Error updating customer:", error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    register: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { dto, message } = yield readRegistration(req.body);
            if (!dto) {
                res.status(400).json({ message });
                return;
            }
            // Check if username or email already exists
            const existingUser = yield userRepository.findOne({
                where: [{ username: dto.username }, { email: dto.email }, { phone: dto.phone }],
            });
            if (existingUser) {
                res.status(400).json({
                    message: "Username, email or phone number already in use",
                });
                return;
            }
            // Create user entity
            const user = new user_entity_1.User();
            user.userRole = "customer";
            // Every self-registered shopper joins the "Customer" group.
            user.customerGroupId = yield (0, customer_group_service_1.getDefaultCustomerGroupId)("customer");
            user.avatar = "";
            user.username = dto.username;
            user.firstname = dto.firstname;
            user.lastname = dto.lastname;
            user.email = dto.email;
            user.phone = dto.phone;
            user.setPassword(dto.password);
            yield userRepository.save(user);
            // Return user data without sensitive information
            const { password: _, refreshToken, resetPasswordOtpAttempts } = user, userResponse = __rest(user, ["password", "refreshToken", "resetPasswordOtpAttempts"]);
            res.status(201).json(userResponse);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    registerWholesaler: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { dto, message } = yield readRegistration(req.body);
            if (!dto) {
                res.status(400).json({ message });
                return;
            }
            // Check if username, email, or phone already exists
            const existingUser = yield userRepository.findOne({
                where: [{ username: dto.username }, { email: dto.email }, { phone: dto.phone }],
            });
            if (existingUser) {
                res.status(400).json({
                    message: "Username, email or phone number already in use",
                });
                return;
            }
            // Ensure wholesaler role exists in RBAC
            const wholesalerRole = yield rbac_service_1.RBACService.getRoleByName("wholesaler");
            if (!wholesalerRole) {
                res.status(500).json({
                    message: "Wholesaler role is not configured",
                });
                return;
            }
            // Create user with wholesaler role
            const user = new user_entity_1.User();
            user.userRole = "wholesaler";
            // Every wholesaler joins the "Wholesaler" group.
            user.customerGroupId = yield (0, customer_group_service_1.getDefaultCustomerGroupId)("wholesaler");
            user.avatar = "";
            user.username = dto.username;
            user.firstname = dto.firstname;
            user.lastname = dto.lastname;
            user.email = dto.email;
            user.phone = dto.phone;
            user.setPassword(dto.password);
            yield userRepository.save(user);
            // Link RBAC role (also syncs user.userRole)
            yield rbac_service_1.RBACService.assignRoleToUser(user.id, wholesalerRole.id);
            const { password: _, refreshToken, resetPasswordOtpAttempts } = user, userResponse = __rest(user, ["password", "refreshToken", "resetPasswordOtpAttempts"]);
            res.status(201).json(userResponse);
        }
        catch (error) {
            console.error("Wholesaler registration error:", error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    login: (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        // ← ADD THIS
        try {
            const identifier = (0, rate_limit_middleware_1.readLoginIdentifier)(req.body);
            const password = String((_b = (_a = req.body) === null || _a === void 0 ? void 0 : _a.password) !== null && _b !== void 0 ? _b : "");
            // Keep email and username namespaces separate. Otherwise a customer
            // username equal to a system user's email could authenticate as either.
            const isEmailIdentifier = identifier.includes("@");
            const user = yield userRepository.findOne({
                where: isEmailIdentifier
                    ? { email: identifier }
                    : { username: identifier },
                select: [
                    "id",
                    "firstname",
                    "lastname",
                    "username",
                    "email",
                    "phone",
                    "password",
                    "avatar",
                    "userRole",
                ],
            });
            if (user && (yield user.comparePassword(password))) {
                yield (0, session_service_1.startSession)(res, user, "store");
                res.status(200).json({
                    id: user.id,
                    firstname: user.firstname,
                    lastname: user.lastname,
                    username: user.username,
                    email: user.email,
                    phone: user.phone,
                    avatar: user.avatar,
                    userRole: user.userRole,
                    accountType: "user",
                });
                return;
            }
            res.status(401).json({ message: "Invalid credentials" });
            // System users are not in use for now; to restore, uncomment and remove the
            // 401 response above.
            // const systemUserQuery = systemUserRepository
            //   .createQueryBuilder("systemUser")
            //   .addSelect("systemUser.password")
            //   .leftJoinAndSelect("systemUser.userGroup", "userGroup");
            // const systemUser = await systemUserQuery
            //   .where(
            //     `LOWER(systemUser.${isEmailIdentifier ? "email" : "username"}) = :identifier`,
            //     { identifier },
            //   )
            //   .getOne();
            //
            // if (!systemUser || !(await systemUser.comparePassword(password))) {
            //   res.status(401).json({ message: "Invalid credentials" });
            //   return;
            // }
            //
            // if (!systemUser.isActive) {
            //   res.status(403).json({ message: "This system user account is disabled" });
            //   return;
            // }
            //
            // setTokens(res, systemUser.id, systemUser.email, "system-user");
            //
            // res.status(200).json({
            //   id: systemUser.id,
            //   firstname: systemUser.firstName,
            //   lastname: systemUser.lastName,
            //   username: systemUser.username,
            //   email: systemUser.email,
            //   phone: "",
            //   avatar: systemUser.image ?? "",
            //   userRole: "system-user",
            //   accountType: "system-user",
            //   userGroup: systemUser.userGroup
            //     ? { id: systemUser.userGroup.id, name: systemUser.userGroup.name }
            //     : null,
            //   accessPermissions: systemUser.userGroup?.accessPermissions ?? [],
            //   modifyPermissions: systemUser.userGroup?.modifyPermissions ?? [],
            // });
        }
        catch (error) {
            next(error);
        }
    }),
    logout: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        // ← ADD THIS
        try {
            (0, helper_1.clearTokens)(res);
            yield (0, session_service_1.endSession)(req.cookies, "store");
            res.status(200).json({
                message: "Logged out successfully",
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    refreshToken: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        // ← ADD THIS
        try {
            const token = (_a = req.cookies) === null || _a === void 0 ? void 0 : _a[helper_1.COOKIE_NAMES.store.refresh];
            if (!(yield (0, session_service_1.renewSession)(res, token, "store"))) {
                res.status(401).json({ message: "Invalid refresh token" });
                return;
            }
            // The new tokens are only in the HTTP-only cookies.
            res.status(200).json({ message: "Session refreshed" });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    requestPasswordReset: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        // ← ADD THIS
        try {
            const { email } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
            const emailNormalized = String(email !== null && email !== void 0 ? email : "").trim().toLowerCase();
            const user = yield userRepository
                .createQueryBuilder("user")
                .where("LOWER(user.email) = :email", { email: emailNormalized })
                .getOne();
            // Same response as a registered email, so the reply never reveals
            // which addresses have an account. Nothing is stored or sent.
            if (!user) {
                res.status(200).json({
                    message: "Password reset OTP sent to your email",
                });
                return;
            }
            const otp = (0, crypto_1.randomInt)(100000, 1000000).toString();
            const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);
            user.resetPasswordOtp = otp;
            user.resetPasswordOtpExpiry = otpExpiry;
            user.resetPasswordOtpAttempts = 0;
            yield userRepository.save(user);
            yield (0, email_1.sendPasswordResetOtp)(user.email, otp);
            res.status(200).json({
                message: "Password reset OTP sent to your email",
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    resetPassword: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        // ← ADD THIS
        try {
            const { email, otp, newPassword } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
            // Checked first, so a rejected password does not use up the code.
            if (typeof newPassword !== "string" ||
                newPassword.length < auth_dto_1.PASSWORD_MIN_LENGTH ||
                newPassword.length > auth_dto_1.PASSWORD_MAX_LENGTH) {
                res.status(400).json({
                    message: `Password must be ${auth_dto_1.PASSWORD_MIN_LENGTH} to ${auth_dto_1.PASSWORD_MAX_LENGTH} characters`,
                });
                return;
            }
            const emailNormalized = String(email !== null && email !== void 0 ? email : "").trim().toLowerCase();
            // Load hidden OTP fields (select: false) explicitly
            const user = yield userRepository
                .createQueryBuilder("user")
                .addSelect(["user.resetPasswordOtp", "user.resetPasswordOtpExpiry"])
                .where("LOWER(user.email) = :email", { email: emailNormalized })
                .getOne();
            const providedOtp = String(otp !== null && otp !== void 0 ? otp : "").trim();
            const now = Date.now();
            const expiryTime = (user === null || user === void 0 ? void 0 : user.resetPasswordOtpExpiry)
                ? new Date(user.resetPasswordOtpExpiry).getTime()
                : 0;
            const hasLiveCode = Boolean(user === null || user === void 0 ? void 0 : user.resetPasswordOtp) && expiryTime >= now;
            // Count the guess before comparing it, so parallel guesses cannot get past
            // the limit. Unknown emails get the same reply as a wrong code.
            const attempt = hasLiveCode
                ? yield userRepository
                    .createQueryBuilder()
                    .update()
                    .set({
                    resetPasswordOtpAttempts: () => '"resetPasswordOtpAttempts" + 1',
                })
                    .where('"id" = :id AND "resetPasswordOtpAttempts" < :max', {
                    id: user.id,
                    max: MAX_RESET_OTP_ATTEMPTS,
                })
                    .execute()
                : null;
            if (!(attempt === null || attempt === void 0 ? void 0 : attempt.affected) || user.resetPasswordOtp !== providedOtp) {
                res.status(400).json({
                    message: "Invalid or expired OTP",
                });
                return;
            }
            user.setPassword(newPassword);
            user.resetPasswordOtp = null;
            user.resetPasswordOtpExpiry = null;
            yield data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
                yield manager.getRepository(user_entity_1.User).save(user);
                yield (0, session_service_1.endAllSessions)(user.id, manager);
            }));
            res.status(200).json({
                message: "Password reset successfully",
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    getAllUsers: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        // ← ADD THIS
        try {
            const page = Math.max(parseInt(String((_a = req.query.page) !== null && _a !== void 0 ? _a : "1"), 10) || 1, 1);
            const limit = Math.max(parseInt(String((_b = req.query.limit) !== null && _b !== void 0 ? _b : "10"), 10) || 10, 1);
            const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
            const userRole = typeof req.query.userRole === "string" ? req.query.userRole.trim() : "";
            const qb = userRepository.createQueryBuilder("user").select([
                "user.id",
                "user.firstname",
                "user.lastname",
                "user.email",
                "user.avatar",
                "user.userRole",
                "user.customerGroupId",
                "user.createdAt",
                "user.updatedAt",
            ]);
            if (search) {
                qb.andWhere(new typeorm_1.Brackets((sub) => sub.where("user.firstname ILIKE :search", { search: `%${search}%` }).orWhere("user.lastname ILIKE :search").orWhere("user.email ILIKE :search").orWhere("user.username ILIKE :search")));
            }
            if (userRole) {
                // "user" (legacy) and "customer" are the same kind of shopper.
                const roles = ["user", "customer"].includes(userRole) ? ["user", "customer"] : [userRole];
                qb.andWhere("user.userRole IN (:...roles)", { roles });
            }
            const [users, total] = yield qb.orderBy("user.createdAt", "DESC").skip((page - 1) * limit).take(limit).getManyAndCount();
            res.status(200).json({ data: users, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    getMe: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        try {
            if (!((_a = req.user) === null || _a === void 0 ? void 0 : _a.id)) {
                res.status(401).json({ message: "Unauthorized" });
                return;
            }
            if (req.user.accountType === "system-user") {
                const systemUser = yield systemUserRepository.findOne({
                    where: { id: req.user.id, isActive: true },
                    relations: { userGroup: true },
                });
                if (!systemUser) {
                    res.status(404).json({ message: "System user not found" });
                    return;
                }
                res.status(200).json({
                    user: {
                        id: systemUser.id,
                        firstname: systemUser.firstName,
                        lastname: systemUser.lastName,
                        username: systemUser.username,
                        email: systemUser.email,
                        avatar: (_b = systemUser.image) !== null && _b !== void 0 ? _b : "",
                        userRole: "system-user",
                        accountType: "system-user",
                        userGroup: { id: systemUser.userGroup.id, name: systemUser.userGroup.name },
                        accessPermissions: (_c = systemUser.userGroup.accessPermissions) !== null && _c !== void 0 ? _c : [],
                        modifyPermissions: (_d = systemUser.userGroup.modifyPermissions) !== null && _d !== void 0 ? _d : [],
                    },
                });
                return;
            }
            const user = yield userRepository.findOne({
                where: { id: req.user.id },
                select: profileSelect,
            });
            if (!user) {
                res.status(404).json({ message: "User not found" });
                return;
            }
            const userRoles = yield rbac_service_1.RBACService.getUserRoles(user.id);
            const permissions = yield rbac_service_1.RBACService.getUserPermissions(user.id);
            res.status(200).json({
                user: Object.assign(Object.assign({}, user), { accountType: "user", roles: userRoles.map((userRole) => userRole.role), permissions }),
            });
        }
        catch (error) {
            console.error("Error fetching current user:", error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    updateMe: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            if (!((_a = req.user) === null || _a === void 0 ? void 0 : _a.id)) {
                res.status(401).json({ message: "Unauthorized" });
                return;
            }
            if (req.user.accountType === "system-user") {
                res.status(403).json({
                    message: "System user profiles must be updated from System Users.",
                });
                return;
            }
            const updateDto = (0, class_transformer_1.plainToInstance)(auth_dto_1.UpdateProfileDto, req.body);
            const errors = yield (0, class_validator_1.validate)(updateDto, {
                whitelist: true,
                forbidNonWhitelisted: true,
            });
            if (errors.length > 0) {
                res.status(400).json({ errors });
                return;
            }
            const allowedFields = [
                "firstname",
                "lastname",
                "username",
                "email",
                "phone",
                "avatar",
            ];
            const hasUpdates = allowedFields.some((field) => updateDto[field] !== undefined);
            if (!hasUpdates) {
                res.status(400).json({
                    message: "At least one profile field is required",
                });
                return;
            }
            const user = yield userRepository.findOne({
                where: { id: req.user.id },
            });
            if (!user) {
                res.status(404).json({ message: "User not found" });
                return;
            }
            const normalizedUsername = updateDto.username !== undefined
                ? updateDto.username.trim().toLowerCase()
                : undefined;
            const normalizedEmail = updateDto.email !== undefined
                ? updateDto.email.trim().toLowerCase()
                : undefined;
            const normalizedPhone = updateDto.phone !== undefined ? updateDto.phone.trim() : undefined;
            if (normalizedUsername && normalizedUsername !== user.username) {
                const existingUser = yield userRepository.findOne({
                    where: { username: normalizedUsername },
                    select: ["id"],
                });
                if (existingUser && existingUser.id !== user.id) {
                    res.status(400).json({ message: "Username already in use" });
                    return;
                }
            }
            if (normalizedEmail && normalizedEmail !== user.email) {
                const existingUser = yield userRepository
                    .createQueryBuilder("user")
                    .select(["user.id"])
                    .where("LOWER(user.email) = :email", { email: normalizedEmail })
                    .getOne();
                if (existingUser && existingUser.id !== user.id) {
                    res.status(400).json({ message: "Email already in use" });
                    return;
                }
            }
            if (normalizedPhone && normalizedPhone !== user.phone) {
                const existingUser = yield userRepository.findOne({
                    where: { phone: normalizedPhone },
                    select: ["id"],
                });
                if (existingUser && existingUser.id !== user.id) {
                    res.status(400).json({ message: "Phone number already in use" });
                    return;
                }
            }
            if (updateDto.firstname !== undefined) {
                user.firstname = updateDto.firstname.trim();
            }
            if (updateDto.lastname !== undefined) {
                user.lastname = updateDto.lastname.trim();
            }
            if (normalizedUsername !== undefined) {
                user.username = normalizedUsername;
            }
            if (normalizedEmail !== undefined) {
                user.email = normalizedEmail;
            }
            if (normalizedPhone !== undefined) {
                user.phone = normalizedPhone;
            }
            if (updateDto.avatar !== undefined) {
                user.avatar = updateDto.avatar.trim() || null;
            }
            yield userRepository.save(user);
            const updatedUser = yield userRepository.findOne({
                where: { id: user.id },
                select: profileSelect,
            });
            res.status(200).json({
                message: "Profile updated successfully",
                user: updatedUser,
            });
        }
        catch (error) {
            console.error("Error updating profile:", error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    getUserById: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        // ← ADD THIS
        try {
            const { id } = req.params;
            if (!id) {
                res.status(400).json({
                    message: "User ID is required",
                });
                return;
            }
            const user = yield userRepository.findOne({
                where: { id },
                select: [
                    "id",
                    "username",
                    "firstname",
                    "lastname",
                    "email",
                    "phone",
                    "avatar",
                    "userRole",
                    "customerGroupId",
                    "createdAt",
                    "updatedAt",
                ],
            });
            if (!user) {
                res.status(404).json({
                    message: "User not found",
                });
                return;
            }
            res.status(200).json({
                success: true,
                data: user,
            });
        }
        catch (error) {
            console.error("Error fetching user by ID:", error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    deleteUser: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { id } = req.params;
            if (!id) {
                res.status(400).json({ message: "User ID is required" });
                return;
            }
            const user = yield userRepository.findOne({ where: { id } });
            if (!user) {
                res.status(404).json({ message: "User not found" });
                return;
            }
            yield userRepository.delete(id);
            res.status(200).json({
                message: "User deleted successfully",
                data: { id },
            });
        }
        catch (error) {
            if ((error === null || error === void 0 ? void 0 : error.code) === "23503") {
                res.status(409).json({
                    message: "This customer has orders or an approval request and cannot be deleted.",
                });
                return;
            }
            console.error("Error deleting user:", error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
};
