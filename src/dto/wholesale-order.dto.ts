import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { AddressDto } from "./order.dto";
import { WholesaleOrderRequestStatus } from "../entities/wholesale-order-request.entity";

export class CreateWholesaleOrderRequestDto {
  @ValidateNested()
  @Type(() => AddressDto)
  shippingAddress: AddressDto;

  @ValidateNested()
  @Type(() => AddressDto)
  @IsOptional()
  billingAddress?: AddressDto;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsUUID()
  @IsOptional()
  cartId?: string;
}

export class UpdateWholesaleOrderRequestStatusDto {
  @IsEnum(WholesaleOrderRequestStatus)
  status: WholesaleOrderRequestStatus;

  // Required when rejecting: the wholesaler sees it as the reason.
  @IsString()
  @IsOptional()
  adminNotes?: string;

  // When approving: add the missing boxes to stock instead of failing with 409.
  @IsBoolean()
  @IsOptional()
  incrementStock?: boolean;
}
