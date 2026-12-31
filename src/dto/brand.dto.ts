import {
  IsString,
  IsOptional,
  Max,
  IsInt,
  Min,
  Matches,
  MaxLength,
} from "class-validator";
const NAME_RULE = /^[A-Za-z0-9 &.'-]+$/;
const NAME_MESSAGE = "Brand name can use letters, numbers, spaces and & . ' - only";

export class CreateBrandDto {
  @IsString()
  @MaxLength(50, { message: "Brand name must be 50 characters or fewer" })
  @Matches(NAME_RULE, { message: NAME_MESSAGE })
  name!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  sortOrder!: number;

  @IsString()
  @MaxLength(255)
  @Matches(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    {
      message:
        "Keyword must contain only lowercase letters, numbers, and hyphens",
    },
  )
  @IsOptional()
  keyword?: string | null;
}

export class UpdateBrandDto {
  @IsString()
  @IsOptional()
  @MaxLength(50, { message: "Brand name must be 50 characters or fewer" })
  @Matches(NAME_RULE, { message: NAME_MESSAGE })
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  @IsOptional()
  sortOrder?: number;

  @IsString()
  @MaxLength(255)
  @Matches(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    {
      message:
        "Keyword must contain only lowercase letters, numbers, and hyphens",
    },
  )
  @IsOptional()
  keyword?: string | null;
}