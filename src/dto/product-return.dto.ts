import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class ReturnItemDto {
  @IsUUID()
  orderItemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  returnReason?: string | null;

  @IsOptional()
  @IsBoolean()
  opened?: boolean;
}

export class UpdateProductReturnDto {
  @IsString()
  @Matches(/\S/, { message: "Choose a return status" })
  @MaxLength(100)
  returnStatus!: string;
}

export class CreateProductReturnDto extends UpdateProductReturnDto {
  @IsUUID()
  orderId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: "Choose at least one item to return" })
  @ArrayMaxSize(500)
  @ArrayUnique((item: ReturnItemDto) => item?.orderItemId, {
    message: "Each item can be listed only once",
  })
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items!: ReturnItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  comment?: string | null;
}
