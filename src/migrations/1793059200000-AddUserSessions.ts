import { MigrationInterface, QueryRunner } from "typeorm";

// One row per login, plus a counter that limits password reset code guesses.
// Run this before starting code that uses it: every login writes a session.
export class AddUserSessions1793059200000 implements MigrationInterface {
  name = "AddUserSessions1793059200000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "user_sessions" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "scope" varchar(10) NOT NULL,
        "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "FK_user_sessions_userId" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_user_sessions_userId" ON "user_sessions" ("userId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "resetPasswordOtpAttempts" integer NOT NULL DEFAULT 0`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "resetPasswordOtpAttempts"`);
    await queryRunner.query(`DROP TABLE "user_sessions"`);
  }
}
