import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class CreateReviewDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  author!: string;

  @IsUUID()
  productId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @IsOptional()
  title?: string;

  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsDateString()
  dateAdded!: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateReviewDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @IsOptional()
  author?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @IsOptional()
  title?: string;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  text?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  @IsOptional()
  rating?: number;

  @IsDateString()
  @IsOptional()
  dateAdded?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

// Shoppers cannot set isActive here or when editing; only an admin hides reviews.
export class SubmitProductReviewDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;
}

// Shopper editing their own review: author, product and date stay fixed.
export class UpdateMyReviewDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @IsOptional()
  title?: string;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  text?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  @IsOptional()
  rating?: number;
}
