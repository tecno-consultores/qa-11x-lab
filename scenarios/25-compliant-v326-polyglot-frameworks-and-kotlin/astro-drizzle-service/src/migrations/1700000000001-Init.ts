import { MigrationInterface, QueryRunner, Table } from "typeorm";

export class Init1700000000001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(new Table({ name: "invoices" }));
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable("invoices");
  }
}
