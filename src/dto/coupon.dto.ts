import {
  IsBoolean,
  IsIn,
  Max,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  IsArray,
  IsUUID,
  ArrayUnique,
} from "class-validator";

export class CreateCouponDto {
  @IsString()
  @MaxLength(255)
  name!: string;

  @IsString()
  @MaxLength(255)
  code!: string;

  @IsString()
  @IsIn(["Percentage", "Fixed Amount"])
  @IsOptional()
  type?: string;

  @IsNumber()
  @Min(0)
  @Max(9999999999.99)
  discount!: number;

  @IsNumber()
  @Min(0)
  @Max(9999999999.99)
  totalAmount!: number;

  @IsBoolean()
  @IsOptional()
  customerLogin?: boolean;

  @IsBoolean()
  @IsOptional()
  freeShipping?: boolean;

  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  @IsOptional()
  productIds?: string[];

  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  @IsOptional()
  categoryIds?: string[];

  @IsString()
  dateStart!: string;

  @IsString()
  dateEnd!: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  usesPerCoupon!: number;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  usesPerCustomer!: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateCouponDto {
  @IsString()
  @MaxLength(255)
  @IsOptional()
  name?: string;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  code?: string;

  @IsString()
  @IsIn(["Percentage", "Fixed Amount"])
  @IsOptional()
  type?: string;

  @IsNumber()
  @Min(0)
  @Max(9999999999.99)
  @IsOptional()
  discount?: number;

  @IsNumber()
  @Min(0)
  @Max(9999999999.99)
  @IsOptional()
  totalAmount?: number;

  @IsBoolean()
  @IsOptional()
  customerLogin?: boolean;

  @IsBoolean()
  @IsOptional()
  freeShipping?: boolean;

  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  @IsOptional()
  productIds?: string[];

  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  @IsOptional()
  categoryIds?: string[];

  @IsString()
  @IsOptional()
  dateStart?: string;

  @IsString()
  @IsOptional()
  dateEnd?: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  @IsOptional()
  usesPerCoupon?: number;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  @IsOptional()
  usesPerCustomer?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class ApplyCouponDto {
  @IsString()
  @MaxLength(255)
  code!: string;

  @IsIn(["regular", "buy-now"])
  @IsOptional()
  cartType?: "regular" | "buy-now";
}
