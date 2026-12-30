import { MigrationInterface, QueryRunner } from "typeorm";

export class PersonalInbox1798567311228 implements MigrationInterface {
    name = 'PersonalInbox1798567311228'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "interviews" ADD "remindedAt" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "messages" ADD "starredBy" text array NOT NULL DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "messages" ADD "archivedBy" text array NOT NULL DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "messages" ADD "deletedBy" text array NOT NULL DEFAULT '{}'`);
        // What was one mark for both people becomes a mark of each.
        await queryRunner.query(`UPDATE "messages" SET "starredBy" = ARRAY["senderEmail", "recipientEmail"]::text[] WHERE "starred"`);
        await queryRunner.query(`UPDATE "messages" SET "archivedBy" = ARRAY["senderEmail", "recipientEmail"]::text[] WHERE "archived"`);
        await queryRunner.query(`ALTER TABLE "messages" DROP COLUMN "starred"`);
        await queryRunner.query(`ALTER TABLE "messages" DROP COLUMN "archived"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "messages" DROP COLUMN "deletedBy"`);
        await queryRunner.query(`ALTER TABLE "messages" DROP COLUMN "archivedBy"`);
        await queryRunner.query(`ALTER TABLE "messages" DROP COLUMN "starredBy"`);
        await queryRunner.query(`ALTER TABLE "interviews" DROP COLUMN "remindedAt"`);
        await queryRunner.query(`ALTER TABLE "messages" ADD "archived" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "messages" ADD "starred" boolean NOT NULL DEFAULT false`);
    }

}
