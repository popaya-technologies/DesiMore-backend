import {
  MaxLength,
  IsString,
  IsBoolean,
  IsOptional,
  Max,
  IsInt,
  IsUUID,
  Matches,
  Min,
} from "class-validator";

const keywordRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateCategoryDto {
  @IsString()
  @MaxLength(255)
  name: string;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  image?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  @IsOptional()
  displayOrder?: number;

  @IsUUID()
  @IsOptional()
  parentCategoryId?: string;

  // SEO. An empty metaTitle or keyword is filled in from the name.
  @IsString()
  @MaxLength(255)
  @IsOptional()
  metaTitle?: string | null;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  metaDescription?: string;

  @IsString()
  @IsOptional()
  metaKeywords?: string;

  @IsString()
  @MaxLength(255)
  @Matches(keywordRegex, {
    message: "Use lowercase letters, numbers, and hyphens without spaces",
  })
  @IsOptional()
  keyword?: string | null;
}

export class UpdateCategoryDto {
  @IsString()
  @MaxLength(255)
  @IsOptional()
  name?: string;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  image?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  @IsOptional()
  displayOrder?: number;

  @IsUUID()
  @IsOptional()
  parentCategoryId?: string | null;

  // SEO
  @IsString()
  @MaxLength(255)
  @IsOptional()
  metaTitle?: string | null;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  metaDescription?: string;

  @IsString()
  @IsOptional()
  metaKeywords?: string;

  @IsString()
  @MaxLength(255)
  @Matches(keywordRegex, {
    message: "Use lowercase letters, numbers, and hyphens without spaces",
  })
  @IsOptional()
  keyword?: string | null;
}
