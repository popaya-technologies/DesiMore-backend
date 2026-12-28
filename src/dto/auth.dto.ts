import { IsEmail, IsIn, IsOptional, isPhoneNumber, IsPhoneNumber, IsString, Matches, MaxLength, MinLength, ValidateBy } from "class-validator";

const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;
const USERNAME_MESSAGE = "Username may contain only letters, numbers, and underscores";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 100;

// Any international number ("+91 ...") or a US number without its country code,
// which the storefront sign-up form allows.
const IsSignUpPhone = () =>
  ValidateBy({
    name: "isSignUpPhone",
    validator: {
      validate: (value) => isPhoneNumber(value) || isPhoneNumber(value, "US"),
      defaultMessage: () => "Please enter a valid phone number",
    },
  });

// Shopper sign-up and staff-created wholesalers.
export class RegisterDto {
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  firstname!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastname!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsSignUpPhone()
  phone!: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

export class UpdateProfileDto {
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @IsOptional()
  firstname?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  @IsOptional()
  lastname?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(50)
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  @IsOptional()
  username?: string;

  @IsEmail()
  @MaxLength(255)
  @IsOptional()
  email?: string;

  @IsPhoneNumber()
  @IsOptional()
  phone?: string;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  avatar?: string;
}

// Admin "Customers" screen: only shopper roles may be created or set here.
export const ADMIN_CUSTOMER_ROLES = ["user", "customer"] as const;

export class AdminCreateCustomerDto {
  @IsIn(ADMIN_CUSTOMER_ROLES as unknown as string[], {
    message: "User Role must be User or Customer",
  })
  user_role!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(50)
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(50)
  firstname!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastname!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsPhoneNumber()
  phone!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password!: string;
}

export class AdminUpdateCustomerDto extends UpdateProfileDto {
  @IsOptional()
  @IsIn(ADMIN_CUSTOMER_ROLES as unknown as string[], {
    message: "User Role must be User or Customer",
  })
  user_role?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password?: string;
}
