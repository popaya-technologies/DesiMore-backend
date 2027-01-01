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
exports.LinkReturnsToOrders1793404800000 = void 0;
// Run this before starting code that uses it: every return query reads these.
// Existing returns are kept; they stay unlinked and can be viewed,
// given another status or deleted.
class LinkReturnsToOrders1793404800000 {
    constructor() {
        this.name = "LinkReturnsToOrders1793404800000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`
      ALTER TABLE "product_returns"
        ADD "linkedOrderId" uuid,
        ADD "state" character varying(20) NOT NULL DEFAULT 'open',
        ADD "refundMethod" character varying(10),
        ADD "refundAmount" numeric(12,2) NOT NULL DEFAULT 0,
        ADD "refundShipping" boolean NOT NULL DEFAULT false,
        ADD "rejectReason" text,
        ADD "closedAt" TIMESTAMP,
        ADD "closedByName" character varying(255),
        ADD CONSTRAINT "FK_e2edf7ca9945186e127d239cfcb" FOREIGN KEY ("linkedOrderId")
          REFERENCES "orders"("id") ON DELETE SET NULL`);
            yield queryRunner.query(`CREATE INDEX "IDX_e2edf7ca9945186e127d239cfc" ON "product_returns" ("linkedOrderId")`);
            yield queryRunner.query(`
      CREATE TABLE "product_return_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "productReturnId" uuid NOT NULL,
        "orderItemId" uuid,
        "productName" character varying NOT NULL,
        "model" character varying(255),
        "options" text,
        "quantity" integer NOT NULL,
        "returnReason" character varying(100),
        "opened" boolean NOT NULL DEFAULT false,
        "restock" boolean,
        CONSTRAINT "PK_4a4ea1ad1e0ddd3309bb5f5513b" PRIMARY KEY ("id"),
        CONSTRAINT "FK_18fb0d74f816f545edba227c574" FOREIGN KEY ("productReturnId")
          REFERENCES "product_returns"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_00749b22ceacbf8f973f366f7b2" FOREIGN KEY ("orderItemId")
          REFERENCES "order_items"("id") ON DELETE SET NULL
      )`);
            yield queryRunner.query(`CREATE INDEX "IDX_18fb0d74f816f545edba227c57" ON "product_return_items" ("productReturnId")`);
            yield queryRunner.query(`CREATE INDEX "IDX_00749b22ceacbf8f973f366f7b" ON "product_return_items" ("orderItemId")`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`DROP TABLE "product_return_items"`);
            yield queryRunner.query(`
      ALTER TABLE "product_returns"
        DROP COLUMN "linkedOrderId",
        DROP COLUMN "state",
        DROP COLUMN "refundMethod",
        DROP COLUMN "refundAmount",
        DROP COLUMN "refundShipping",
        DROP COLUMN "rejectReason",
        DROP COLUMN "closedAt",
        DROP COLUMN "closedByName"`);
        });
    }
}
exports.LinkReturnsToOrders1793404800000 = LinkReturnsToOrders1793404800000;
