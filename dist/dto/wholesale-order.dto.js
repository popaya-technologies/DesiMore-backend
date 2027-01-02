"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UpdateWholesaleOrderRequestStatusDto = exports.CreateWholesaleOrderRequestDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const order_dto_1 = require("./order.dto");
const wholesale_order_request_entity_1 = require("../entities/wholesale-order-request.entity");
class CreateWholesaleOrderRequestDto {
}
exports.CreateWholesaleOrderRequestDto = CreateWholesaleOrderRequestDto;
__decorate([
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => order_dto_1.AddressDto),
    __metadata("design:type", order_dto_1.AddressDto)
], CreateWholesaleOrderRequestDto.prototype, "shippingAddress", void 0);
__decorate([
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => order_dto_1.AddressDto),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", order_dto_1.AddressDto)
], CreateWholesaleOrderRequestDto.prototype, "billingAddress", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateWholesaleOrderRequestDto.prototype, "notes", void 0);
__decorate([
    (0, class_validator_1.IsUUID)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateWholesaleOrderRequestDto.prototype, "cartId", void 0);
class UpdateWholesaleOrderRequestStatusDto {
}
exports.UpdateWholesaleOrderRequestStatusDto = UpdateWholesaleOrderRequestStatusDto;
__decorate([
    (0, class_validator_1.IsEnum)(wholesale_order_request_entity_1.WholesaleOrderRequestStatus),
    __metadata("design:type", String)
], UpdateWholesaleOrderRequestStatusDto.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)()
    // Plain text only: no < or >, so no HTML tags or scripts can be stored.
    ,
    (0, class_validator_1.MaxLength)(500, { message: "Admin notes must be 500 characters or fewer" }),
    (0, class_validator_1.Matches)(/^[^<>]*$/, { message: "Admin notes cannot contain < or > (no HTML or scripts)" }),
    __metadata("design:type", String)
], UpdateWholesaleOrderRequestStatusDto.prototype, "adminNotes", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], UpdateWholesaleOrderRequestStatusDto.prototype, "incrementStock", void 0);
