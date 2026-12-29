import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { Transform, Type } from "class-transformer";
import { SelectedOptionDto } from "./selected-option.dto";

export const GUEST_PAYMENT_METHODS = ["cash", "card", "bank_transfer"] as const;
export const GUEST_PAYMENT_STATUSES = ["pending", "completed"] as const;
export const GUEST_FULFILLMENT_METHODS = ["handover", "delivery"] as const;

// Largest amount an order item column can hold.
export const MAX_AMOUNT = 99999999.99;

const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
const money = { maxDecimalPlaces: 2 };

// Name and phone are always needed; the email may be left empty.
export class GuestContactDto {
  @Trim() @IsString() @Length(1, 60) firstName: string;
  @Trim() @IsString() @Length(1, 60) lastName: string;
  @Trim()
  @ValidateIf((_, value) => value !== undefined && value !== null && value !== "")
  @IsEmail()
  @MaxLength(255)
  email?: string;
  @Trim() @IsString() @Length(8, 20) phone: string;

  // Checked by the service, because only delivery needs them.
  @Trim() @IsOptional() @IsString() @MaxLength(160) address?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(60) city?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(60) state?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(20) zipCode?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(60) country?: string;
}

export class GuestOrderItemDto {
  @IsUUID() productId: string;
  @IsInt() @Min(1) @Max(1000000) quantity: number;
  // Unit prices entered by the admin; discountedPrice is charged when present.
  @IsNumber(money) @Min(0) @Max(MAX_AMOUNT) price: number;
  @IsOptional()
  @IsNumber(money)
  @Min(0)
  @Max(MAX_AMOUNT)
  discountedPrice?: number | null;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SelectedOptionDto)
  selectedOptions?: SelectedOptionDto[];
}

export class CreateGuestOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => GuestOrderItemDto)
  items: GuestOrderItemDto[];

  @IsIn(GUEST_FULFILLMENT_METHODS)
  fulfillmentMethod: (typeof GUEST_FULFILLMENT_METHODS)[number];

  @IsObject()
  @ValidateNested()
  @Type(() => GuestContactDto)
  billingAddress: GuestContactDto;

  // Defaults to the billing address.
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => GuestContactDto)
  shippingAddress?: GuestContactDto;

  @IsIn(GUEST_PAYMENT_METHODS)
  paymentMethod: (typeof GUEST_PAYMENT_METHODS)[number];

  @IsIn(GUEST_PAYMENT_STATUSES)
  paymentStatus: (typeof GUEST_PAYMENT_STATUSES)[number];

  @Trim() @IsOptional() @IsString() @MaxLength(120) transactionId?: string;

  // Order status code; the default order status is used when omitted.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  status?: string;

  @IsOptional() @IsNumber(money) @Min(0) @Max(MAX_AMOUNT) tax?: number;
  @IsOptional() @IsNumber(money) @Min(0) @Max(MAX_AMOUNT) shipping?: number;
  @IsOptional() @IsNumber(money) @Min(0) @Max(MAX_AMOUNT) discount?: number;

  @Trim() @IsOptional() @IsString() @MaxLength(10000) customerNote?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(10000) adminNote?: string;
}
