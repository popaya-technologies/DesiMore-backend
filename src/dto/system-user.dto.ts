import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

export const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;
export const USERNAME_MESSAGE = "Username may contain only letters, numbers, and underscores";

export class CreateSystemUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username!: string;

  @IsUUID()
  userGroupId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastName!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  image?: string;

  @IsString()
  @MinLength(1)
  password!: string;

  @IsString()
  @MinLength(1)
  confirmPassword!: string;

  @IsBoolean()
  isActive!: boolean;
}

export class UpdateSystemUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  username!: string;

  @IsUUID()
  userGroupId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastName!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  image?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  password?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  confirmPassword?: string;

  @IsBoolean()
  isActive!: boolean;
}
