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
exports.UpdateSeoUrlDto = exports.CreateSeoUrlDto = void 0;
const class_validator_1 = require("class-validator");
const SEO_KEYWORD_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
class CreateSeoUrlDto {
}
exports.CreateSeoUrlDto = CreateSeoUrlDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/\S/, { message: "query must not be blank" }),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CreateSeoUrlDto.prototype, "query", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(SEO_KEYWORD_PATTERN, {
        message: "keyword must contain lowercase letters, numbers and single hyphens only",
    }),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CreateSeoUrlDto.prototype, "keyword", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/\S/, { message: "store must not be blank" }),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CreateSeoUrlDto.prototype, "store", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/\S/, { message: "language must not be blank" }),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CreateSeoUrlDto.prototype, "language", void 0);
__decorate([
    (0, class_validator_1.IsUUID)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateSeoUrlDto.prototype, "languageId", void 0);
class UpdateSeoUrlDto {
}
exports.UpdateSeoUrlDto = UpdateSeoUrlDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/\S/, { message: "query must not be blank" }),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], UpdateSeoUrlDto.prototype, "query", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/\S/, { message: "store must not be blank" }),
    (0, class_validator_1.Matches)(SEO_KEYWORD_PATTERN, {
        message: "keyword must contain lowercase letters, numbers and single hyphens only",
    }),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], UpdateSeoUrlDto.prototype, "keyword", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/\S/, { message: "language must not be blank" }),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], UpdateSeoUrlDto.prototype, "store", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], UpdateSeoUrlDto.prototype, "language", void 0);
__decorate([
    (0, class_validator_1.ValidateIf)((_, value) => value !== undefined),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], UpdateSeoUrlDto.prototype, "languageId", void 0);
