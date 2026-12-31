import {
  IsString,
  IsBoolean,
  IsArray,
  IsNumber,
  IsInt,
  IsUUID,
  IsIn,
  Min,
  Max,
  MaxLength,
  ArrayMaxSize,
  ArrayUnique,
  ValidateNested,
  ValidateIf,
  Matches,
  IsDateString,
} from "class-validator";
import { Exclude, Type, Transform } from "class-transformer";
export const LENGTH_CLASSES = ["inch", "centimeter", "millimeter"];
export const WEIGHT_CLASSES = ["pound", "kilogram", "gram", "ounce"];
export const OPTION_TYPES = [
  "checkbox",
  "select",
  "radio",
  "text",
  "textarea",
  "file",
  "date",
  "time",
  "datetime",
];
const optional = (_: unknown, value: unknown) => value !== undefined;
const nullable = (_: unknown, value: unknown) =>
  value !== undefined && value !== null;
export class AttributeDto {
  @ValidateIf(optional) @IsUUID() id?: string;
  @IsUUID() attributeId: string;
  @IsString() @MaxLength(255) @Matches(/\S/) name: string;
  @IsString() @MaxLength(50000) text: string;
  @ValidateIf(optional) @IsInt() @Min(0) sortOrder?: number;
}
export class OptionValueDto {
  @ValidateIf(optional) @IsUUID() id?: string;
  @ValidateIf(optional) @IsUUID() optionValueId?: string;
  @IsString() @MaxLength(255) @Matches(/\S/) value: string;
  @IsInt() @Min(0) @Max(2147483647) quantity: number;
  @ValidateIf(optional) @IsBoolean() subtractStock?: boolean;
  @ValidateIf(optional) @IsIn(["+", "-"]) pricePrefix?: "+" | "-";
  @ValidateIf(optional)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  price?: number;
  // Older admin clients still send these fields. Drop them before validation.
  @Exclude({ toClassOnly: true }) private pointsPrefix?: unknown;
  @Exclude({ toClassOnly: true }) private points?: unknown;
  @ValidateIf(optional) @IsIn(["+", "-"]) weightPrefix?: "+" | "-";
  @ValidateIf(optional)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99999999.99)
  weight?: number;
}
export class OptionDto {
  @ValidateIf(optional) @IsUUID() id?: string;
  @IsUUID() optionId: string;
  @IsString() @MaxLength(255) @Matches(/\S/) name: string;
  @IsIn(OPTION_TYPES) type: string;
  @IsBoolean() required: boolean;
  @ValidateIf(optional) @IsInt() @Min(0) sortOrder?: number;
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OptionValueDto)
  values: OptionValueDto[];
}
export class DiscountDto {
  @ValidateIf(optional) @IsUUID() id?: string;
  // Must be an existing customer group (checked in the product service).
  @IsUUID() customerGroupId: string;
  @IsInt() @Min(1) @Max(99999) quantity: number;
  @IsInt() @Min(0) @Max(999) priority: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99999999.99) price: number;
  @ValidateIf(nullable)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateStart?: string | null;
  @ValidateIf(nullable)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateEnd?: string | null;
}
export class ProductImageDto {
  @ValidateIf(optional) @IsUUID() id?: string;
  @IsString() @MaxLength(2048) url: string;
  @IsBoolean() isMain: boolean;
  @IsInt() @Min(0) sortOrder: number;
}
export class DownloadDto {
  @IsString() @Matches(/\S/) @MaxLength(255) name: string;
  @IsString() @MaxLength(2048) url: string;
}
export class PackageDimensionsDto {
  @ValidateIf(nullable) @IsNumber() @Min(0) length?: number;
  @ValidateIf(nullable) @IsNumber() @Min(0) width?: number;
  @ValidateIf(nullable) @IsNumber() @Min(0) height?: number;
}
export class CreateProductDto {
  @ValidateIf(optional)
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  title?: string;
  @ValidateIf(optional)
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  model?: string;
  @ValidateIf(optional)
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  metaTitle?: string;
  @ValidateIf(optional) @IsString() @MaxLength(100000) summary?: string;
  @ValidateIf(nullable) @IsString() @MaxLength(100) sku?: string | null;
  @ValidateIf(nullable) @IsString() @MaxLength(100) mpn?: string | null;
  @ValidateIf(nullable) @IsString() @MaxLength(255) metaDescription?:
    string | null;
  @ValidateIf(nullable) @IsString() @MaxLength(255) metaKeyword?: string | null;
  @ValidateIf(optional)
  @IsString()
  @MaxLength(500)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "seoKeyword must contain lowercase letters, numbers and single hyphens only",
  })
  seoKeyword?: string;
  @ValidateIf(nullable) @IsString() @MaxLength(2000) tag?: string | null;
  @ValidateIf(optional)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  price?: number;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  discountPrice?: number | null;
  // null means the product is not sold wholesale.
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  wholesalePrice?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99999999.99)
  weight?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  length?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  width?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  height?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99999999.99)
  wholesaleWeight?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  wholesaleLength?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  wholesaleWidth?: number | null;
  @ValidateIf(nullable)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  wholesaleHeight?: number | null;
  @ValidateIf(optional)
  @Transform(({ value }) => (typeof value === "number" ? String(value) : value))
  @IsString()
  @Matches(/^\d{1,9}$/)
  quantity?: string;
  @ValidateIf(nullable) @IsInt() @Min(1) @Max(2147483647) unitsPerCarton?:
    number | null;
  @ValidateIf(nullable)
  @Transform(({ value }) => (typeof value === "number" ? String(value) : value))
  @IsString()
  @Matches(/^[1-9]\d{0,8}$/)
  wholesaleOrderQuantity?: string | null;
  @ValidateIf(optional)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  minimumQuantity?: number;
  @ValidateIf(optional)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  wholesaleMinimumQuantity?: number;
  @ValidateIf(optional) @IsInt() @Min(0) @Max(2147483647) sortOrder?: number;
  @ValidateIf(optional)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  wholesaleQuantity?: number;
  // Accepted for old clients but ignored: inStock is derived from quantity.
  @ValidateIf(optional) @IsBoolean() inStock?: boolean;
  @ValidateIf(optional) @IsBoolean() isActive?: boolean;
  @ValidateIf(optional) @IsBoolean() subtractStock?: boolean;
  @ValidateIf(optional) @IsBoolean() requiresShipping?: boolean;
  @ValidateIf(optional) @IsBoolean() wholesaleRequiresShipping?: boolean;
  @ValidateIf(nullable)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateAvailable?: string | null;
  @ValidateIf(nullable)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  wholesaleDateAvailable?: string | null;
  // Must match a Length / Weight Class from admin (checked in the product service).
  @ValidateIf(optional) @IsString() @MaxLength(100) lengthClass?: string;
  @ValidateIf(optional) @IsString() @MaxLength(100) wholesaleLengthClass?: string;
  @ValidateIf(optional) @IsString() @MaxLength(100) weightClass?: string;
  @ValidateIf(optional) @IsString() @MaxLength(100) wholesaleWeightClass?: string;
  @ValidateIf(optional) @IsUUID() stockStatusId?: string;
  @ValidateIf(nullable) @IsUUID() brandId?: string | null;
  @ValidateIf(nullable) @IsUUID() taxClassId?: string | null;
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  categoryIds?: string[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  relatedProductIds?: string[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  downloadIds?: string[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  images?: string[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  attributes?: AttributeDto[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  options?: OptionDto[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DiscountDto)
  discounts?: DiscountDto[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  imageDetails?: ProductImageDto[];
  @ValidateIf(nullable)
  @ValidateNested()
  @Type(() => PackageDimensionsDto)
  package?: PackageDimensionsDto | null;
}
export class UpdateProductDto extends CreateProductDto {}
