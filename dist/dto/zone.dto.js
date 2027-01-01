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
exports.UpdateZoneDto = exports.CreateZoneDto = void 0;
const class_validator_1 = require("class-validator");
// An empty string clears the code; otherwise letters, numbers and dashes only (e.g. "CA", "MH", "AU-NSW").
const ZONE_CODE_PATTERN = /^([A-Za-z0-9-]{1,32})?$/;
const ZONE_CODE_MESSAGE = "Zone code can contain only letters, numbers and dashes (max 32)";
class CreateZoneDto {
}
exports.CreateZoneDto = CreateZoneDto;
__decorate([
    (0, class_validator_1.IsUUID)("all", { message: "Please select a country" }),
    __metadata("design:type", String)
], CreateZoneDto.prototype, "countryId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: "Zone name is required" }),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CreateZoneDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(ZONE_CODE_PATTERN, { message: ZONE_CODE_MESSAGE }),
    __metadata("design:type", String)
], CreateZoneDto.prototype, "code", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateZoneDto.prototype, "status", void 0);
class UpdateZoneDto {
}
exports.UpdateZoneDto = UpdateZoneDto;
__decorate([
    (0, class_validator_1.ValidateIf)((_, value) => value !== undefined),
    (0, class_validator_1.IsUUID)("all", { message: "Please select a country" }),
    __metadata("design:type", String)
], UpdateZoneDto.prototype, "countryId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: "Zone name is required" }),
    (0, class_validator_1.MaxLength)(255),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateZoneDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(ZONE_CODE_PATTERN, { message: ZONE_CODE_MESSAGE }),
    __metadata("design:type", String)
], UpdateZoneDto.prototype, "code", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], UpdateZoneDto.prototype, "status", void 0);
