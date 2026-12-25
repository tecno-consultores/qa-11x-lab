import { MigrationInterface, QueryRunner } from "typeorm";

export class Init1700000000001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("CREATE TABLE unrelated_items (id INT)");
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("DROP TABLE unrelated_items");
  }
}
