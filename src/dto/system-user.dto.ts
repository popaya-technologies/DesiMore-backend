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

const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;
const USERNAME_MESSAGE = "Username may contain only letters, numbers, and underscores";

export class CreateSystemUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username!: string;

  @IsUUID()
  userGroupId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsOptional()
  @IsString()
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
  @MaxLength(100)
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username!: string;

  @IsUUID()
  userGroupId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsOptional()
  @IsString()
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
