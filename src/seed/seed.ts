import { AppDataSource } from "../data-source";
import { Category } from "../entities/category.entity";
import { Brand } from "../entities/brand.entity";
import { User } from "../entities/user.entity";
import { PASSWORD_MIN_LENGTH } from "../dto/auth.dto";
import { RBACService } from "../services/rbac.service";
import { RolePermission } from "../entities/role-permission.entity";
import { UserRole } from "../entities/user-role.entity";

// Super admin details come from .env, so no credentials live in the code.
const readAdminSeed = () => {
  const read = (key: string) => {
    const value = process.env[key]?.trim();
    if (!value) throw new Error(`${key} is not set in .env`);
    return value;
  };
  const password = read("SEED_ADMIN_PASSWORD");
  if (password.length < PASSWORD_MIN_LENGTH)
    throw new Error(
      `SEED_ADMIN_PASSWORD must be at least ${PASSWORD_MIN_LENGTH} characters`,
    );
  return {
    firstname: read("SEED_ADMIN_FIRSTNAME"),
    lastname: read("SEED_ADMIN_LASTNAME"),
    username: read("SEED_ADMIN_USERNAME").toLowerCase(),
    email: read("SEED_ADMIN_EMAIL").toLowerCase(),
    phone: read("SEED_ADMIN_PHONE"),
    password,
  };
};

async function seed() {
  // Read first, so a missing setting stops the seed before it writes anything.
  const adminSeed = readAdminSeed();
  await AppDataSource.initialize();
  const rolePermissionRepository = AppDataSource.getRepository(RolePermission);
  const userRoleRepository = AppDataSource.getRepository(UserRole);

  const ensureRole = async (name: string, description?: string) => {
    const existing = await RBACService.getRoleByName(name);
    if (existing) {
      return existing;
    }
    return RBACService.createRole(name, description);
  };

  const ensurePermission = async ({
    name,
    resource,
    action,
  }: {
    name: string;
    resource: string;
    action: string;
  }) => {
    const existing = await RBACService.getPermissionByName(name);
    if (existing) {
      return existing;
    }
    return RBACService.createPermission(
      name,
      resource,
      action,
      `Permission to ${action} ${resource}`,
    );
  };

  const assignPermissionsToRole = async (
    roleId: string,
    permissionIds: string[],
  ) => {
    if (!permissionIds.length) {
      return;
    }

    const existing = await rolePermissionRepository.find({
      where: { roleId },
    });
    const existingIds = new Set(existing.map((rp) => rp.permissionId));

    for (const permissionId of permissionIds) {
      if (!existingIds.has(permissionId)) {
        await RBACService.assignPermissionToRole(roleId, permissionId);
        existingIds.add(permissionId);
      }
    }
  };

  const ensureUserRole = async (userId: string, roleId: string) => {
    const exists = await userRoleRepository.findOne({
      where: { userId, roleId },
    });
    if (!exists) {
      await RBACService.assignRoleToUser(userId, roleId);
    }
  };

  // Create basic roles
  const adminRole = await ensureRole("admin", "Administrator with full access");
  const customerRole = await ensureRole("customer", "Regular customer");
  const wholesalerRole = await ensureRole("wholesaler", "Wholesale customer");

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
  permissions.push(
    { name: "read-upload", resource: "upload", action: "read" },
    { name: "delete-upload", resource: "upload", action: "delete" },
    { name: "read-error-log", resource: "error-log", action: "read" },
    { name: "delete-error-log", resource: "error-log", action: "delete" },
  );
  for (const perm of permissions) {
    const permission = await ensurePermission(perm);
    createdPermissions.push(permission);
  }

  const permissionMap = new Map(
    createdPermissions.map((permission) => [permission.name, permission]),
  );

  await assignPermissionsToRole(
    adminRole.id,
    createdPermissions.map((permission) => permission.id),
  );

  const basicCustomerPerms = createdPermissions.filter(
    (p) =>
      (p.resource === "product" && p.action === "read") ||
      (p.resource === "order" && ["create", "read"].includes(p.action)) ||
      (p.resource === "customer-approval" && p.action === "create"),
  );

  await assignPermissionsToRole(
    customerRole.id,
    basicCustomerPerms.map((permission) => permission.id),
  );

  const wholesalerPermissionNames = [
    "read-product",
    "create-wholesale-order-request",
    "read-wholesale-order-request",
    "create-customer-approval",
  ];
  const wholesalerPermissionIds = wholesalerPermissionNames
    .map((name) => permissionMap.get(name))
    .filter((permission): permission is (typeof createdPermissions)[number] =>
      Boolean(permission),
    )
    .map((permission) => permission.id);
  await assignPermissionsToRole(wholesalerRole.id, wholesalerPermissionIds);

  //category creation
  const categories = [
    { name: "Fruits & Vegetables", description: "Fresh fruits and vegetables" },
    { name: "Dairy & Eggs", description: "Milk, cheese, eggs and more" },
    { name: "Meat & Seafood", description: "Fresh meat and seafood" },
    { name: "Bakery", description: "Bread, cakes and pastries" },
    { name: "Beverages", description: "Drinks and juices" },
  ];

  const categoryRepository = AppDataSource.getRepository(Category);
  for (const cat of categories) {
    const existing = await categoryRepository.findOne({
      where: { name: cat.name },
    });
    if (!existing) {
      await categoryRepository.save(categoryRepository.create(cat));
    }
  }

  const brands = [
    { name: "Fresh Harvest", description: "Trusted source for farm produce" },
    { name: "Daily Dairy", description: "Premium dairy partner" },
    { name: "Ocean Catch", description: "Seafood specialists" },
  ];

  const brandRepository = AppDataSource.getRepository(Brand);
  for (const brand of brands) {
    const existing = await brandRepository.findOne({
      where: { name: brand.name },
    });
    if (!existing) {
      await brandRepository.save(brandRepository.create(brand));
    }
  }
  // Super admin ("su") account, configured by the SEED_ADMIN_* variables in .env.
  const userRepository = AppDataSource.getRepository(User);
  let admin = await userRepository.findOne({
    where: { email: adminSeed.email },
  });
  if (!admin) {
    admin = new User();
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
  await userRepository.save(admin);

  // Assign admin role to admin user
  await ensureUserRole(admin.id, adminRole.id);

  console.log("Database seeded successfully");
  console.log(`Super admin ready: ${admin.email}`);

  process.exit(0);
}

seed().catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});
