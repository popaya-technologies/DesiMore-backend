"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AddVoucherReturnAndRefundTracking1793232000000 = void 0;
// Run this before starting code that uses it: every order and payment query
// reads these columns.
class AddVoucherReturnAndRefundTracking1793232000000 {
    constructor() {
        this.name = "AddVoucherReturnAndRefundTracking1793232000000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`ALTER TABLE "orders" ADD "giftVoucherReturned" boolean NOT NULL DEFAULT false`);
            yield queryRunner.query(`ALTER TABLE "payments" ADD "refundedAmount" numeric(12,2) NOT NULL DEFAULT 0`);
            // Cancelling an order already returned its voucher amount. A gateway refund
            // also cancelled the order, but did not return it.
            yield queryRunner.query(`UPDATE "orders" SET "giftVoucherReturned" = true
       WHERE "giftVoucherAmount" > 0 AND "status" = 'cancelled' AND "paymentStatus" = 'cancelled'`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "refundedAmount"`);
            yield queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "giftVoucherReturned"`);
        });
    }
}
exports.AddVoucherReturnAndRefundTracking1793232000000 = AddVoucherReturnAndRefundTracking1793232000000;
