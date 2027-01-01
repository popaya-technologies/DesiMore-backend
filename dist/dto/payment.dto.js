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
exports.CheckoutPaymentDto = exports.ResolveRefundDto = exports.RefundPaymentDto = exports.ProcessPaymentDto = void 0;
const class_validator_1 = require("class-validator");
const order_dto_1 = require("./order.dto");
// The gateway takes at most 16 digits. The last digit is a check digit (Luhn),
// which catches most typing mistakes.
const isCardNumber = (value) => typeof value === "string" &&
    /^\d{13,16}$/.test(value) &&
    [...value].reverse().reduce((sum, char, index) => {
        const digit = Number(char) * (index % 2 ? 2 : 1);
        return sum + (digit > 9 ? digit - 9 : digit);
    }, 0) %
        10 ===
        0;
const IsCardNumber = () => (0, class_validator_1.ValidateBy)({ name: "isCardNumber", validator: { validate: isCardNumber } }, { message: "Invalid card number" });
// A card is valid through the last day of its month, in the latest time zone.
const isNotExpired = (value) => {
    const match = /^(\d{2})\/?(\d{2})$/.exec(String(value));
    // Another format is reported by its own rule.
    if (!match)
        return true;
    const end = Date.UTC(2000 + Number(match[2]), Number(match[1]), 1, 12);
    return Date.now() < end;
};
const IsNotExpired = () => (0, class_validator_1.ValidateBy)({ name: "isNotExpired", validator: { validate: isNotExpired } }, { message: "This card has expired" });
class ProcessPaymentDto {
}
exports.ProcessPaymentDto = ProcessPaymentDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ProcessPaymentDto.prototype, "orderId", void 0);
__decorate([
    IsCardNumber(),
    __metadata("design:type", String)
], ProcessPaymentDto.prototype, "cardNumber", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^(0[1-9]|1[0-2])\/?([0-9]{2})$/, {
        message: "Invalid expiration date (MM/YY)",
    }),
    IsNotExpired(),
    __metadata("design:type", String)
], ProcessPaymentDto.prototype, "expirationDate", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{3,4}$/, { message: "Invalid CVV" }),
    __metadata("design:type", String)
], ProcessPaymentDto.prototype, "cardCode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    __metadata("design:type", Number)
], ProcessPaymentDto.prototype, "amount", void 0);
class RefundPaymentDto {
}
exports.RefundPaymentDto = RefundPaymentDto;
__decorate([
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", Number)
], RefundPaymentDto.prototype, "amount", void 0);
class ResolveRefundDto {
}
exports.ResolveRefundDto = ResolveRefundDto;
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ResolveRefundDto.prototype, "sent", void 0);
// New DTO to support pay-then-create flow (no pre-existing orderId)
class CheckoutPaymentDto extends order_dto_1.CreateOrderDto {
}
exports.CheckoutPaymentDto = CheckoutPaymentDto;
__decorate([
    IsCardNumber(),
    __metadata("design:type", String)
], CheckoutPaymentDto.prototype, "cardNumber", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^(0[1-9]|1[0-2])\/?([0-9]{2})$/u, {
        message: "Invalid expiration date (MM/YY)",
    }),
    IsNotExpired(),
    __metadata("design:type", String)
], CheckoutPaymentDto.prototype, "expirationDate", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{3,4}$/u, { message: "Invalid CVV" }),
    __metadata("design:type", String)
], CheckoutPaymentDto.prototype, "cardCode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    __metadata("design:type", Number)
], CheckoutPaymentDto.prototype, "amount", void 0);
