import {
  IsString,
  IsOptional,
  Max,
  IsInt,
  IsBoolean,
  IsUrl,
  Min,
  MaxLength,
} from "class-validator";

export class CreateCarrierDto {
  @IsString()
  @MaxLength(255)
  name!: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  trackingNoLength!: number;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  match?: string;

  @IsUrl()
  @IsOptional()
  @MaxLength(500)
  carrierUrl?: string | null;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  sortOrder!: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateCarrierDto {
  @IsString()
  @MaxLength(255)
  @IsOptional()
  name?: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  @IsOptional()
  trackingNoLength?: number;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  match?: string;

  @IsUrl()
  @IsOptional()
  @MaxLength(500)
  carrierUrl?: string | null;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  @IsOptional()
  sortOrder?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
