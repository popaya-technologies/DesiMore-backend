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
Object.defineProperty(exports, "__esModule", { value: true });
const data_source_1 = require("../data-source");
const category_entity_1 = require("../entities/category.entity");
const brand_entity_1 = require("../entities/brand.entity");
const user_entity_1 = require("../entities/user.entity");
const auth_dto_1 = require("../dto/auth.dto");
const rbac_service_1 = require("../services/rbac.service");
const role_permission_entity_1 = require("../entities/role-permission.entity");
const user_role_entity_1 = require("../entities/user-role.entity");
// Super admin details come from .env, so no credentials live in the code.
const readAdminSeed = () => {
    const read = (key) => {
        var _a;
        const value = (_a = process.env[key]) === null || _a === void 0 ? void 0 : _a.trim();
        if (!value)
            throw new Error(`${key} is not set in .env`);
        return value;
    };
    const password = read("SEED_ADMIN_PASSWORD");
    if (password.length < auth_dto_1.PASSWORD_MIN_LENGTH)
        throw new Error(`SEED_ADMIN_PASSWORD must be at least ${auth_dto_1.PASSWORD_MIN_LENGTH} characters`);
    return {
        firstname: read("SEED_ADMIN_FIRSTNAME"),
        lastname: read("SEED_ADMIN_LASTNAME"),
        username: read("SEED_ADMIN_USERNAME").toLowerCase(),
        email: read("SEED_ADMIN_EMAIL").toLowerCase(),
        phone: read("SEED_ADMIN_PHONE"),
        password,
    };
};
function seed() {
    return __awaiter(this, void 0, void 0, function* () {
        // Read first, so a missing setting stops the seed before it writes anything.
        const adminSeed = readAdminSeed();
        yield data_source_1.AppDataSource.initialize();
        const rolePermissionRepository = data_source_1.AppDataSource.getRepository(role_permission_entity_1.RolePermission);
        const userRoleRepository = data_source_1.AppDataSource.getRepository(user_role_entity_1.UserRole);
        const ensureRole = (name, description) => __awaiter(this, void 0, void 0, function* () {
            const existing = yield rbac_service_1.RBACService.getRoleByName(name);
            if (existing) {
                return existing;
            }
            return rbac_service_1.RBACService.createRole(name, description);
        });
        const ensurePermission = (_a) => __awaiter(this, [_a], void 0, function* ({ name, resource, action, }) {
            const existing = yield rbac_service_1.RBACService.getPermissionByName(name);
            if (existing) {
                return existing;
            }
            return rbac_service_1.RBACService.createPermission(name, resource, action, `Permission to ${action} ${resource}`);
        });
        const assignPermissionsToRole = (roleId, permissionIds) => __awaiter(this, void 0, void 0, function* () {
            if (!permissionIds.length) {
                return;
            }
            const existing = yield rolePermissionRepository.find({
                where: { roleId },
            });
            const existingIds = new Set(existing.map((rp) => rp.permissionId));
            for (const permissionId of permissionIds) {
                if (!existingIds.has(permissionId)) {
                    yield rbac_service_1.RBACService.assignPermissionToRole(roleId, permissionId);
                    existingIds.add(permissionId);
                }
            }
        });
        const ensureUserRole = (userId, roleId) => __awaiter(this, void 0, void 0, function* () {
            const exists = yield userRoleRepository.findOne({
                where: { userId, roleId },
            });
            if (!exists) {
                yield rbac_service_1.RBACService.assignRoleToUser(userId, roleId);
            }
        });
        // Create basic roles
        const adminRole = yield ensureRole("admin", "Administrator with full access");
        const customerRole = yield ensureRole("customer", "Regular customer");
        const wholesalerRole = yield ensureRole("wholesaler", "Wholesale customer");
        // Create permissions
        const permissions = [
            // Role permissions
            { name: "create-role", resource: "role", action: "create" },
            { name: "read-role", resource: "role", action: "read" },
            { name: "update-role", resource: "role", action: "update" },
            { name: "delete-role", resource: "role", action: "delete" },
            // Permission permissions
            { name: "create-permission", resource: "permission", action: "create" },
            { name: "read-permission", resource: "permission", action: "read" },
            { name: "update-permission", resource: "permission", action: "update" },
            { name: "delete-permission", resource: "permission", action: "delete" },
            // User permissions
            { name: "create-user", resource: "user", action: "create" },
            { name: "read-user", resource: "user", action: "read" },
            { name: "update-user", resource: "user", action: "update" },
            { name: "delete-user", resource: "user", action: "delete" },
            // Customer Approval permissions
            {
                name: "create-customer-approval",
                resource: "customer-approval",
                action: "create",
            },
            {
                name: "read-customer-approval",
                resource: "customer-approval",
                action: "read",
            },
            {
                name: "update-customer-approval",
                resource: "customer-approval",
                action: "update",
            },
            // User-Role permissions
            { name: "create-user-role", resource: "user-role", action: "create" },
            { name: "read-user-role", resource: "user-role", action: "read" },
            { name: "delete-user-role", resource: "user-role", action: "delete" },
            // Role-Permission permissions
            {
                name: "create-role-permission",
                resource: "role-permission",
                action: "create",
            },
            {
                name: "read-role-permission",
                resource: "role-permission",
                action: "read",
            },
            {
                name: "delete-role-permission",
                resource: "role-permission",
                action: "delete",
            },
            // Product permissions
            { name: "create-product", resource: "product", action: "create" },
            { name: "read-product", resource: "product", action: "read" },
            { name: "update-product", resource: "product", action: "update" },
            { name: "delete-product", resource: "product", action: "delete" },
            // Order permissions
            { name: "create-order", resource: "order", action: "create" },
            { name: "read-order", resource: "order", action: "read" },
            { name: "update-order", resource: "order", action: "update" },
            { name: "delete-order", resource: "order", action: "delete" },
            // Category permissions
            { name: "create-category", resource: "category", action: "create" },
            { name: "read-category", resource: "category", action: "read" },
            { name: "update-category", resource: "category", action: "update" },
            { name: "delete-category", resource: "category", action: "delete" },
            // Parent category permissions
            {
                name: "create-parent-category",
                resource: "parent-category",
                action: "create",
            },
            {
                name: "read-parent-category",
                resource: "parent-category",
                action: "read",
            },
            {
                name: "update-parent-category",
                resource: "parent-category",
                action: "update",
            },
            {
                name: "delete-parent-category",
                resource: "parent-category",
                action: "delete",
            },
            // Brand permissions
            { name: "create-brand", resource: "brand", action: "create" },
            { name: "read-brand", resource: "brand", action: "read" },
            { name: "update-brand", resource: "brand", action: "update" },
            { name: "delete-brand", resource: "brand", action: "delete" },
            // Wholesale order request permissions
            {
                name: "create-wholesale-order-request",
                resource: "wholesale-order-request",
                action: "create",
            },
            {
                name: "read-wholesale-order-request",
                resource: "wholesale-order-request",
                action: "read",
            },
            {
                name: "read-all-wholesale-order-request",
                resource: "wholesale-order-request",
                action: "read-all",
            },
            {
                name: "update-wholesale-order-request",
                resource: "wholesale-order-request",
                action: "update-status",
            },
        ];
        const createdPermissions = [];
        permissions.push({ name: "read-upload", resource: "upload", action: "read" }, { name: "delete-upload", resource: "upload", action: "delete" }, { name: "read-error-log", resource: "error-log", action: "read" }, { name: "delete-error-log", resource: "error-log", action: "delete" });
        for (const perm of permissions) {
            const permission = yield ensurePermission(perm);
            createdPermissions.push(permission);
        }
        const permissionMap = new Map(createdPermissions.map((permission) => [permission.name, permission]));
        yield assignPermissionsToRole(adminRole.id, createdPermissions.map((permission) => permission.id));
        const basicCustomerPerms = createdPermissions.filter((p) => (p.resource === "product" && p.action === "read") ||
            (p.resource === "order" && ["create", "read"].includes(p.action)) ||
            (p.resource === "customer-approval" && p.action === "create"));
        yield assignPermissionsToRole(customerRole.id, basicCustomerPerms.map((permission) => permission.id));
        const wholesalerPermissionNames = [
            "read-product",
            "create-wholesale-order-request",
            "read-wholesale-order-request",
            "create-customer-approval",
        ];
        const wholesalerPermissionIds = wholesalerPermissionNames
            .map((name) => permissionMap.get(name))
            .filter((permission) => Boolean(permission))
            .map((permission) => permission.id);
        yield assignPermissionsToRole(wholesalerRole.id, wholesalerPermissionIds);
        //category creation
        const categories = [
            { name: "Fruits & Vegetables", description: "Fresh fruits and vegetables" },
            { name: "Dairy & Eggs", description: "Milk, cheese, eggs and more" },
            { name: "Meat & Seafood", description: "Fresh meat and seafood" },
            { name: "Bakery", description: "Bread, cakes and pastries" },
            { name: "Beverages", description: "Drinks and juices" },
        ];
        const categoryRepository = data_source_1.AppDataSource.getRepository(category_entity_1.Category);
        for (const cat of categories) {
            const existing = yield categoryRepository.findOne({
                where: { name: cat.name },
            });
            if (!existing) {
                yield categoryRepository.save(categoryRepository.create(cat));
            }
        }
        const brands = [
            { name: "Fresh Harvest", description: "Trusted source for farm produce" },
            { name: "Daily Dairy", description: "Premium dairy partner" },
            { name: "Ocean Catch", description: "Seafood specialists" },
        ];
        const brandRepository = data_source_1.AppDataSource.getRepository(brand_entity_1.Brand);
        for (const brand of brands) {
            const existing = yield brandRepository.findOne({
                where: { name: brand.name },
            });
            if (!existing) {
                yield brandRepository.save(brandRepository.create(brand));
            }
        }
        // Super admin ("su") account, configured by the SEED_ADMIN_* variables in .env.
        const userRepository = data_source_1.AppDataSource.getRepository(user_entity_1.User);
        let admin = yield userRepository.findOne({
            where: { email: adminSeed.email },
        });
        if (!admin) {
            admin = new user_entity_1.User();
            admin.firstname = adminSeed.firstname;
            admin.lastname = adminSeed.lastname;
            admin.username = adminSeed.username;
            admin.email = adminSeed.email;
            admin.phone = adminSeed.phone;
            admin.setPassword(adminSeed.password);
        }
        // Also repairs an admin that an older version of this seed left without "su".
        // An existing account keeps its password.
        admin.userRole = "su";
        yield userRepository.save(admin);
        // Assign admin role to admin user
        yield ensureUserRole(admin.id, adminRole.id);
        console.log("Database seeded successfully");
        console.log(`Super admin ready: ${admin.email}`);
        process.exit(0);
    });
}
seed().catch((error) => {
    console.error("Seeding failed:", error);
    process.exit(1);
});
