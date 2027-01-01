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
exports.CreateGuestOrderDto = exports.GuestOrderItemDto = exports.GuestContactDto = exports.MAX_AMOUNT = exports.GUEST_FULFILLMENT_METHODS = exports.GUEST_PAYMENT_STATUSES = exports.GUEST_PAYMENT_METHODS = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const selected_option_dto_1 = require("./selected-option.dto");
exports.GUEST_PAYMENT_METHODS = ["cash", "card", "bank_transfer"];
exports.GUEST_PAYMENT_STATUSES = ["pending", "completed"];
exports.GUEST_FULFILLMENT_METHODS = ["handover", "delivery"];
// Largest amount an order item column can hold.
exports.MAX_AMOUNT = 99999999.99;
const Trim = () => (0, class_transformer_1.Transform)(({ value }) => (typeof value === "string" ? value.trim() : value));
const money = { maxDecimalPlaces: 2 };
// Name and phone are always needed; the email may be left empty.
class GuestContactDto {
}
exports.GuestContactDto = GuestContactDto;
__decorate([
    Trim(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 60),
    __metadata("design:type", String)
], GuestContactDto.prototype, "firstName", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 60),
    __metadata("design:type", String)
], GuestContactDto.prototype, "lastName", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.ValidateIf)((_, value) => value !== undefined && value !== null && value !== ""),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], GuestContactDto.prototype, "email", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(8, 20),
    __metadata("design:type", String)
], GuestContactDto.prototype, "phone", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], GuestContactDto.prototype, "address", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], GuestContactDto.prototype, "city", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], GuestContactDto.prototype, "state", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], GuestContactDto.prototype, "zipCode", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], GuestContactDto.prototype, "country", void 0);
class GuestOrderItemDto {
}
exports.GuestOrderItemDto = GuestOrderItemDto;
__decorate([
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GuestOrderItemDto.prototype, "productId", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(1000000),
    __metadata("design:type", Number)
], GuestOrderItemDto.prototype, "quantity", void 0);
__decorate([
    (0, class_validator_1.IsNumber)(money),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(exports.MAX_AMOUNT),
    __metadata("design:type", Number)
], GuestOrderItemDto.prototype, "price", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(money),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(exports.MAX_AMOUNT),
    __metadata("design:type", Number)
], GuestOrderItemDto.prototype, "discountedPrice", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => selected_option_dto_1.SelectedOptionDto),
    __metadata("design:type", Array)
], GuestOrderItemDto.prototype, "selectedOptions", void 0);
class CreateGuestOrderDto {
}
exports.CreateGuestOrderDto = CreateGuestOrderDto;
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => GuestOrderItemDto),
    __metadata("design:type", Array)
], CreateGuestOrderDto.prototype, "items", void 0);
__decorate([
    (0, class_validator_1.IsIn)(exports.GUEST_FULFILLMENT_METHODS),
    __metadata("design:type", Object)
], CreateGuestOrderDto.prototype, "fulfillmentMethod", void 0);
__decorate([
    (0, class_validator_1.IsObject)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => GuestContactDto),
    __metadata("design:type", GuestContactDto)
], CreateGuestOrderDto.prototype, "billingAddress", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => GuestContactDto),
    __metadata("design:type", GuestContactDto)
], CreateGuestOrderDto.prototype, "shippingAddress", void 0);
__decorate([
    (0, class_validator_1.IsIn)(exports.GUEST_PAYMENT_METHODS),
    __metadata("design:type", Object)
], CreateGuestOrderDto.prototype, "paymentMethod", void 0);
__decorate([
    (0, class_validator_1.IsIn)(exports.GUEST_PAYMENT_STATUSES),
    __metadata("design:type", Object)
], CreateGuestOrderDto.prototype, "paymentStatus", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CreateGuestOrderDto.prototype, "transactionId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    (0, class_validator_1.Matches)(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    __metadata("design:type", String)
], CreateGuestOrderDto.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(money),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(exports.MAX_AMOUNT),
    __metadata("design:type", Number)
], CreateGuestOrderDto.prototype, "tax", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(money),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(exports.MAX_AMOUNT),
    __metadata("design:type", Number)
], CreateGuestOrderDto.prototype, "shipping", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(money),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(exports.MAX_AMOUNT),
    __metadata("design:type", Number)
], CreateGuestOrderDto.prototype, "discount", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(10000),
    __metadata("design:type", String)
], CreateGuestOrderDto.prototype, "customerNote", void 0);
__decorate([
    Trim(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(10000),
    __metadata("design:type", String)
], CreateGuestOrderDto.prototype, "adminNote", void 0);
