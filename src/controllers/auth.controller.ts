import { NextFunction, Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { User } from "../entities/user.entity";
import { SystemUser } from "../entities/system-user.entity";
import {
  AdminCreateCustomerDto,
  AdminUpdateCustomerDto,
  UpdateProfileDto,
} from "../dto/auth.dto";
import {
  generateAccessToken,
  generateRefreshToken,
  getTokenScope,
  verifyRefreshToken,
} from "../utils/jwt";
import * as bcrypt from "bcryptjs";
import { sendPasswordResetOtp } from "../utils/email";
import { clearTokens, setTokens } from "../utils/helper";
import { validate } from "class-validator";
import { plainToInstance } from "class-transformer";
import { RBACService } from "../services/rbac.service";
import { Brackets } from "typeorm";
import { getDefaultCustomerGroupId } from "../services/customer-group.service";

const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;
const isValidUsername = (value: unknown): value is string =>
  typeof value === "string" && USERNAME_PATTERN.test(value.trim());

const userRepository = AppDataSource.getRepository(User);
const systemUserRepository = AppDataSource.getRepository(SystemUser);

const profileSelect: Array<keyof User> = [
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
const firstValidationMessage = (
  errors: Awaited<ReturnType<typeof validate>>,
): string => {
  const first = errors[0];
  if (first && (first.value === undefined || first.value === null)) {
    return `${first.property} is required`;
  }
  const constraints = first?.constraints ?? {};
  return Object.values(constraints)[0] ?? "Invalid customer data";
};

// Case-insensitive duplicate check for username, email and phone.
const findDuplicateField = async (
  fields: { username?: string; email?: string; phone?: string },
  excludeId?: string,
): Promise<string | null> => {
  const checks: Array<[keyof typeof fields, string]> = [
    ["username", "Username"],
    ["email", "Email"],
    ["phone", "Phone number"],
  ];
  for (const [key, label] of checks) {
    const value = fields[key];
    if (!value) continue;
    const qb = userRepository
      .createQueryBuilder("user")
      .select(["user.id"])
      .where(
        key === "phone"
          ? "user.phone = :value"
          : `LOWER(user.${key}) = :value`,
        { value: key === "phone" ? value : value.toLowerCase() },
      );
    if (excludeId) qb.andWhere("user.id != :excludeId", { excludeId });
    if (await qb.getOne()) return `${label} already in use`;
  }
  return null;
};

export const AuthController = {
  // Admin Customers screen: create a shopper account (role User or Customer).
  adminCreateCustomer: async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(AdminCreateCustomerDto, req.body ?? {});
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ message: firstValidationMessage(errors) });
        return;
      }

      const username = dto.username.trim().toLowerCase();
      const email = dto.email.trim().toLowerCase();
      const phone = dto.phone.trim();

      const duplicate = await findDuplicateField({ username, email, phone });
      if (duplicate) {
        res.status(400).json({ message: duplicate });
        return;
      }

      const user = new User();
      // Admin-created shoppers are stored as "customer" ("user" is accepted
      // from older clients) and join the "Customer" group.
      user.userRole = "customer";
      user.customerGroupId = await getDefaultCustomerGroupId("customer");
      user.avatar = "";
      user.username = username;
      user.firstname = dto.firstname.trim();
      user.lastname = dto.lastname.trim();
      user.email = email;
      user.phone = phone;
      user.setPassword(dto.password);
      await userRepository.save(user);

      const created = await userRepository.findOne({
        where: { id: user.id },
        select: profileSelect,
      });
      res.status(201).json({ success: true, data: created });
    } catch (error) {
      console.error("Error creating customer:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  // Admin Customers screen: edit a shopper account; never grants staff roles.
  adminUpdateCustomer: async (req: Request, res: Response): Promise<void> => {
    try {
      const body = { ...(req.body ?? {}) };
      // An empty password field in the edit form means "keep the current one".
      if (body.password === "" || body.password === null) delete body.password;

      const dto = plainToInstance(AdminUpdateCustomerDto, body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ message: firstValidationMessage(errors) });
        return;
      }

      const user = await userRepository.findOne({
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

      const username = dto.username?.trim().toLowerCase();
      const email = dto.email?.trim().toLowerCase();
      const phone = dto.phone?.trim();

      const duplicate = await findDuplicateField(
        {
          username: username !== user.username ? username : undefined,
          email: email !== user.email ? email : undefined,
          phone: phone !== user.phone ? phone : undefined,
        },
        user.id,
      );
      if (duplicate) {
        res.status(400).json({ message: duplicate });
        return;
      }

      if (dto.firstname !== undefined) user.firstname = dto.firstname.trim();
      if (dto.lastname !== undefined) user.lastname = dto.lastname.trim();
      if (username) user.username = username;
      if (email) user.email = email;
      if (phone) user.phone = phone;
      // Wholesalers keep their role; every other shopper is a "customer"
      // (this also upgrades legacy "user" accounts when edited).
      if (user.userRole !== "wholesaler") {
        user.userRole = "customer";
      }
      if (dto.password) user.setPassword(dto.password);
      await userRepository.save(user);

      const updated = await userRepository.findOne({
        where: { id: user.id },
        select: profileSelect,
      });
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      console.error("Error updating customer:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  register: async (req: Request, res: Response): Promise<void> => {
    try {
      const { username, firstname, lastname, email, phone, password } =
        req.body;

      if (!isValidUsername(username)) {
        res.status(400).json({
          message: "Username may contain only letters, numbers, and underscores",
        });
        return;
      }
      const normalizedUsername = username.trim().toLowerCase();
      const normalizedEmail = String(email ?? "").trim().toLowerCase();

      // Check if username or email already exists
      const existingUser = await userRepository.findOne({
        where: [{ username: normalizedUsername }, { email: normalizedEmail }, { phone }],
      });

      if (existingUser) {
        res.status(400).json({
          message: "Username, email or phone number already in use",
        });
        return;
      }

      // Create user entity
      const user = new User();
      user.userRole = "customer";
      // Every self-registered shopper joins the "Customer" group.
      user.customerGroupId = await getDefaultCustomerGroupId("customer");
      user.avatar = "";
      user.username = normalizedUsername;
      user.firstname = firstname;
      user.lastname = lastname;
      user.email = normalizedEmail;
      user.phone = phone;
      user.setPassword(password);

      await userRepository.save(user);

      // Return user data without sensitive information
      const { password: _, refreshToken, ...userResponse } = user;

      res.status(201).json(userResponse);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  registerWholesaler: async (req: Request, res: Response): Promise<void> => {
    try {
      const { username, firstname, lastname, email, phone, password } =
        req.body;

      if (!isValidUsername(username)) {
        res.status(400).json({
          message: "Username may contain only letters, numbers, and underscores",
        });
        return;
      }
      const normalizedUsername = username.trim().toLowerCase();
      const normalizedEmail = String(email ?? "").trim().toLowerCase();

      // Check if username, email, or phone already exists
      const existingUser = await userRepository.findOne({
        where: [{ username: normalizedUsername }, { email: normalizedEmail }, { phone }],
      });

      if (existingUser) {
        res.status(400).json({
          message: "Username, email or phone number already in use",
        });
        return;
      }

      // Ensure wholesaler role exists in RBAC
      const wholesalerRole = await RBACService.getRoleByName("wholesaler");
      if (!wholesalerRole) {
        res.status(500).json({
          message: "Wholesaler role is not configured",
        });
        return;
      }

      // Create user with wholesaler role
      const user = new User();
      user.userRole = "wholesaler";
      // Every wholesaler joins the "Wholesaler" group.
      user.customerGroupId = await getDefaultCustomerGroupId("wholesaler");
      user.avatar = "";
      user.username = normalizedUsername;
      user.firstname = firstname;
      user.lastname = lastname;
      user.email = normalizedEmail;
      user.phone = phone;
      user.setPassword(password);

      await userRepository.save(user);

      // Link RBAC role (also syncs user.userRole)
      await RBACService.assignRoleToUser(user.id, wholesalerRole.id);

      const { password: _, refreshToken, ...userResponse } = user;

      res.status(201).json(userResponse);
    } catch (error) {
      console.error("Wholesaler registration error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  login: async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    // ← ADD THIS
    try {
      const identifier = String(req.body.email ?? req.body.username ?? "")
        .trim()
        .toLowerCase();
      const password = String(req.body.password ?? "");

      // Keep email and username namespaces separate. Otherwise a customer
      // username equal to a system user's email could authenticate as either.
      const isEmailIdentifier = identifier.includes("@");
      const user = await userRepository.findOne({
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
          "refreshToken",
          "avatar",
          "userRole",
        ],
      });

      if (user && (await user.comparePassword(password))) {
        const { refreshToken } = setTokens(res, user.id, user.email, "user");

        await userRepository.update(user.id, { refreshToken });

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
    } catch (error) {
      next(error);
    }
  },

  logout: async (req: Request, res: Response): Promise<void> => {
    // ← ADD THIS
    try {
      const { refreshToken } = req.cookies;
      if (refreshToken) {
        const decoded = verifyRefreshToken(refreshToken);
        const user = decoded.accountType === "system-user"
          ? null
          : await userRepository.findOne({ where: { id: decoded.userId } });

        if (user) {
          await userRepository.update(user.id, { refreshToken: null });
        }
      }

      clearTokens(res);
      res.status(200).json({
        message: "Logged out successfully",
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  refreshToken: async (req: Request, res: Response): Promise<void> => {
    // ← ADD THIS
    try {
      const { refreshToken } = req.cookies;
      if (!refreshToken) {
        res.status(400).json({
          message: "Refresh token missing",
        });
        return;
      }

      const decoded = verifyRefreshToken(refreshToken);

      if (getTokenScope(decoded) !== "store") {
        res.status(400).json({ message: "Invalid refresh token" });
        return;
      }

      // System users are not in use for now; uncomment to restore.
      // if (decoded.accountType === "system-user") {
      //   const systemUser = await systemUserRepository.findOne({
      //     where: { id: decoded.userId, isActive: true },
      //   });
      //
      //   if (!systemUser) {
      //     res.status(400).json({ message: "Invalid refresh token" });
      //     return;
      //   }
      //
      //   const tokens = setTokens(res, systemUser.id, systemUser.email, "system-user");
      //   res.status(200).json(tokens);
      //   return;
      // }

      const user = await userRepository.findOne({
        where: { id: decoded.userId },
        select: ["id", "email", "refreshToken"],
      });

      if (!user || user.refreshToken !== refreshToken) {
        res.status(400).json({
          message: "Invalid refresh token",
        });
        return;
      }

      const { accessToken, refreshToken: newRefreshToken } = setTokens(
        res,
        user.id,
        user.email,
        "user",
      );

      await userRepository.update(user.id, { refreshToken: newRefreshToken });

      res.status(200).json({
        accessToken,
        refreshToken: newRefreshToken,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  requestPasswordReset: async (req: Request, res: Response): Promise<void> => {
    // ← ADD THIS
    try {
      const { email } = req.body;
      const emailNormalized = String(email ?? "").trim().toLowerCase();

      const user = await userRepository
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

      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

      user.resetPasswordOtp = otp;
      user.resetPasswordOtpExpiry = otpExpiry;
      await userRepository.save(user);

      await sendPasswordResetOtp(user.email, otp);

      res.status(200).json({
        message: "Password reset OTP sent to your email",
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  resetPassword: async (req: Request, res: Response): Promise<void> => {
    // ← ADD THIS
    try {
      const { email, otp, newPassword } = req.body;
      const emailNormalized = String(email ?? "").trim().toLowerCase();
      // Load hidden OTP fields (select: false) explicitly
      const user = await userRepository
        .createQueryBuilder("user")
        .addSelect(["user.resetPasswordOtp", "user.resetPasswordOtpExpiry"])
        .where("LOWER(user.email) = :email", { email: emailNormalized })
        .getOne();

      if (!user) {
        res.status(404).json({
          message: "User not found",
        });
        return;
      }

      const providedOtp = String(otp ?? "").trim();
      const now = Date.now();
      const expiryTime = user.resetPasswordOtpExpiry
        ? new Date(user.resetPasswordOtpExpiry).getTime()
        : 0;
      if (
        !user.resetPasswordOtp ||
        user.resetPasswordOtp !== providedOtp ||
        !user.resetPasswordOtpExpiry ||
        expiryTime < now
      ) {
        res.status(400).json({
          message: "Invalid or expired OTP",
        });
        return;
      }

      user.setPassword(newPassword);
      user.resetPasswordOtp = null;
      user.resetPasswordOtpExpiry = null;
      user.refreshToken = null;

      await userRepository.save(user);

      res.status(200).json({
        message: "Password reset successfully",
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  getAllUsers: async (req: Request, res: Response): Promise<void> => {
    // ← ADD THIS
    try {
      const page = Math.max(parseInt(String(req.query.page ?? "1"), 10) || 1, 1);
      const limit = Math.max(parseInt(String(req.query.limit ?? "10"), 10) || 10, 1);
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
        qb.andWhere(new Brackets((sub) => sub.where("user.firstname ILIKE :search", { search: `%${search}%` }).orWhere("user.lastname ILIKE :search").orWhere("user.email ILIKE :search").orWhere("user.username ILIKE :search")));
      }
      if(userRole){
        // "user" (legacy) and "customer" are the same kind of shopper.
        const roles = ["user", "customer"].includes(userRole) ? ["user", "customer"] : [userRole];
        qb.andWhere("user.userRole IN (:...roles)", { roles });
      }
      const [users, total] = await qb.orderBy("user.createdAt", "DESC").skip((page - 1) * limit).take(limit).getManyAndCount();
      res.status(200).json({ data: users, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  getMe: async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user?.id) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      if (req.user.accountType === "system-user") {
        const systemUser = await systemUserRepository.findOne({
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
            avatar: systemUser.image ?? "",
            userRole: "system-user",
            accountType: "system-user",
            userGroup: { id: systemUser.userGroup.id, name: systemUser.userGroup.name },
            accessPermissions: systemUser.userGroup.accessPermissions ?? [],
            modifyPermissions: systemUser.userGroup.modifyPermissions ?? [],
          },
        });
        return;
      }

      const user = await userRepository.findOne({
        where: { id: req.user.id },
        select: profileSelect,
      });

      if (!user) {
        res.status(404).json({ message: "User not found" });
        return;
      }

      const userRoles = await RBACService.getUserRoles(user.id);
      const permissions = await RBACService.getUserPermissions(user.id);

      res.status(200).json({
        user: {
          ...user,
          accountType: "user",
          roles: userRoles.map((userRole) => userRole.role),
          permissions,
        },
      });
    } catch (error) {
      console.error("Error fetching current user:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  updateMe: async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user?.id) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      if (req.user.accountType === "system-user") {
        res.status(403).json({
          message: "System user profiles must be updated from System Users.",
        });
        return;
      }

      const updateDto = plainToInstance(UpdateProfileDto, req.body);
      const errors = await validate(updateDto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      if (errors.length > 0) {
        res.status(400).json({ errors });
        return;
      }

      const allowedFields: Array<keyof UpdateProfileDto> = [
        "firstname",
        "lastname",
        "username",
        "email",
        "phone",
        "avatar",
      ];

      const hasUpdates = allowedFields.some(
        (field) => updateDto[field] !== undefined
      );

      if (!hasUpdates) {
        res.status(400).json({
          message: "At least one profile field is required",
        });
        return;
      }

      const user = await userRepository.findOne({
        where: { id: req.user.id },
      });

      if (!user) {
        res.status(404).json({ message: "User not found" });
        return;
      }

      const normalizedUsername =
        updateDto.username !== undefined
          ? updateDto.username.trim().toLowerCase()
          : undefined;
      const normalizedEmail =
        updateDto.email !== undefined
          ? updateDto.email.trim().toLowerCase()
          : undefined;
      const normalizedPhone =
        updateDto.phone !== undefined ? updateDto.phone.trim() : undefined;

      if (normalizedUsername && normalizedUsername !== user.username) {
        const existingUser = await userRepository.findOne({
          where: { username: normalizedUsername },
          select: ["id"],
        });

        if (existingUser && existingUser.id !== user.id) {
          res.status(400).json({ message: "Username already in use" });
          return;
        }
      }

      if (normalizedEmail && normalizedEmail !== user.email) {
        const existingUser = await userRepository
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
        const existingUser = await userRepository.findOne({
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

      await userRepository.save(user);

      const updatedUser = await userRepository.findOne({
        where: { id: user.id },
        select: profileSelect,
      });

      res.status(200).json({
        message: "Profile updated successfully",
        user: updatedUser,
      });
    } catch (error) {
      console.error("Error updating profile:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  getUserById: async (req: Request, res: Response): Promise<void> => {
    // ← ADD THIS
    try {
      const { id } = req.params;

      if (!id) {
        res.status(400).json({
          message: "User ID is required",
        });
        return;
      }

      const user = await userRepository.findOne({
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
    } catch (error) {
      console.error("Error fetching user by ID:", error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  deleteUser: async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;

      if (!id) {
        res.status(400).json({ message: "User ID is required" });
        return;
      }

      const user = await userRepository.findOne({ where: { id } });
      if (!user) {
        res.status(404).json({ message: "User not found" });
        return;
      }

      await userRepository.delete(id);

      res.status(200).json({
        message: "User deleted successfully",
        data: { id },
      });
    } catch (error) {
      console.error("Error deleting user:", error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  },
};
