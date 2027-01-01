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
exports.SetProductsDto = exports.LinkProductsDto = exports.UpsertMessageDto = void 0;
const class_validator_1 = require("class-validator");
class UpsertMessageDto {
}
exports.UpsertMessageDto = UpsertMessageDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: "Key is required" }),
    (0, class_validator_1.MaxLength)(100, { message: "Key must be 100 characters or fewer" }),
    __metadata("design:type", String)
], UpsertMessageDto.prototype, "key", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: "Message is required" }),
    (0, class_validator_1.MaxLength)(150, { message: "Message must be 150 characters or fewer" }),
    __metadata("design:type", String)
], UpsertMessageDto.prototype, "message", void 0);
class LinkProductsDto {
}
exports.LinkProductsDto = LinkProductsDto;
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.IsUUID)("4", { each: true }),
    __metadata("design:type", Array)
], LinkProductsDto.prototype, "productIds", void 0);
class SetProductsDto {
}
exports.SetProductsDto = SetProductsDto;
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsUUID)("4", { each: true }),
    __metadata("design:type", Array)
], SetProductsDto.prototype, "productIds", void 0);
