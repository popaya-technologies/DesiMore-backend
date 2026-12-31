import { MigrationInterface, QueryRunner } from "typeorm";

// Run this before starting code that uses it: every return query reads these.
// Existing returns are kept; they stay unlinked and can be viewed,
// given another status or deleted.
export class LinkReturnsToOrders1793404800000 implements MigrationInterface {
  name = "LinkReturnsToOrders1793404800000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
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
    await queryRunner.query(
      `CREATE INDEX "IDX_e2edf7ca9945186e127d239cfc" ON "product_returns" ("linkedOrderId")`,
    );
    await queryRunner.query(`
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
    await queryRunner.query(
      `CREATE INDEX "IDX_18fb0d74f816f545edba227c57" ON "product_return_items" ("productReturnId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_00749b22ceacbf8f973f366f7b" ON "product_return_items" ("orderItemId")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "product_return_items"`);
    await queryRunner.query(`
      ALTER TABLE "product_returns"
        DROP COLUMN "linkedOrderId",
        DROP COLUMN "state",
        DROP COLUMN "refundMethod",
        DROP COLUMN "refundAmount",
        DROP COLUMN "refundShipping",
        DROP COLUMN "rejectReason",
        DROP COLUMN "closedAt",
        DROP COLUMN "closedByName"`);
  }
}
