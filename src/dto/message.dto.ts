import { ArrayNotEmpty, IsArray, IsNotEmpty, IsString, IsUUID, MaxLength } from "class-validator";

export class UpsertMessageDto {
  // The key column holds up to 100 characters; longer would fail with a 500.
  @IsString()
  @IsNotEmpty({ message: "Key is required" })
  @MaxLength(100, { message: "Key must be 100 characters or fewer" })
  key: string;

  // A ticker shows one short line.
  @IsString()
  @IsNotEmpty({ message: "Message is required" })
  @MaxLength(150, { message: "Message must be 150 characters or fewer" })
  message: string;
}

export class LinkProductsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID("4", { each: true })
  productIds: string[];
}

export class SetProductsDto {
  @IsArray()
  @IsUUID("4", { each: true })
  productIds: string[];
}
