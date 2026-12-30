import {
  IsBoolean,
  IsString,
  IsNumber,
  Min,
  Matches,
  IsNotEmpty,
  ValidateNested,
  IsOptional,
  ValidateBy,
} from "class-validator";
import { Type } from "class-transformer";
import { AddressDto, CreateOrderDto } from "./order.dto";

// The gateway takes at most 16 digits. The last digit is a check digit (Luhn),
// which catches most typing mistakes.
const isCardNumber = (value: unknown) =>
  typeof value === "string" &&
  /^\d{13,16}$/.test(value) &&
  [...value].reverse().reduce((sum, char, index) => {
    const digit = Number(char) * (index % 2 ? 2 : 1);
    return sum + (digit > 9 ? digit - 9 : digit);
  }, 0) %
    10 ===
    0;

const IsCardNumber = () =>
  ValidateBy(
    { name: "isCardNumber", validator: { validate: isCardNumber } },
    { message: "Invalid card number" },
  );

// A card is valid through the last day of its month, in the latest time zone.
const isNotExpired = (value: unknown) => {
  const match = /^(\d{2})\/?(\d{2})$/.exec(String(value));
  // Another format is reported by its own rule.
  if (!match) return true;
  const end = Date.UTC(2000 + Number(match[2]), Number(match[1]), 1, 12);
  return Date.now() < end;
};

const IsNotExpired = () =>
  ValidateBy(
    { name: "isNotExpired", validator: { validate: isNotExpired } },
    { message: "This card has expired" },
  );

export class ProcessPaymentDto {
  @IsString()
  @IsNotEmpty()
  orderId: string;

  @IsCardNumber()
  cardNumber: string;

  @IsString()
  @Matches(/^(0[1-9]|1[0-2])\/?([0-9]{2})$/, {
    message: "Invalid expiration date (MM/YY)",
  })
  @IsNotExpired()
  expirationDate: string;

  @IsString()
  @Matches(/^\d{3,4}$/, { message: "Invalid CVV" })
  cardCode: string;

  // Ignored: a retry always charges the stored order total.
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;
}

export class RefundPaymentDto {
  @IsNumber()
  @Min(0.01)
  @IsNotEmpty()
  amount: number;
}

export class ResolveRefundDto {
  // Whether the gateway shows that the unclear refund went through.
  @IsBoolean()
  sent: boolean;
}

// New DTO to support pay-then-create flow (no pre-existing orderId)
export class CheckoutPaymentDto extends CreateOrderDto {
  @IsCardNumber()
  cardNumber: string;

  @IsString()
  @Matches(/^(0[1-9]|1[0-2])\/?([0-9]{2})$/u, {
    message: "Invalid expiration date (MM/YY)",
  })
  @IsNotExpired()
  expirationDate: string;

  @IsString()
  @Matches(/^\d{3,4}$/u, { message: "Invalid CVV" })
  cardCode: string;

  // Allow optional explicit amount, but it will be ignored in favor of server-side cart total
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;
}
