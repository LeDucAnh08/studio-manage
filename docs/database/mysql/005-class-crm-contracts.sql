-- Additive class CRM workflow & contract storage for classYearbook
-- Applied explicitly after 004-print-orders.sql; preserves 001..004 baseline schemas.

ALTER TABLE `classYearbook`
  ADD COLUMN `pipeline_stage` VARCHAR(32) NOT NULL DEFAULT 'not_started',
  ADD COLUMN `customer_source` VARCHAR(255) NULL,
  ADD COLUMN `assigned_sale_id` BIGINT UNSIGNED NULL,
  ADD COLUMN `expected_shoot_date` DATETIME(3) NULL,
  ADD COLUMN `deposit_amount` DECIMAL(18,0) NOT NULL DEFAULT 0,
  ADD COLUMN `deposit_date` DATETIME(3) NULL,
  ADD COLUMN `drive_folder_id` VARCHAR(255) NULL,
  ADD COLUMN `drive_folder_url` TEXT NULL,
  ADD COLUMN `contract_url` TEXT NULL,
  ADD COLUMN `contract_data` JSON NULL,
  ADD COLUMN `activity_logs` JSON NULL,
  ADD KEY `ix_class_pipeline_stage` (`pipeline_stage`),
  ADD KEY `ix_class_assigned_sale` (`assigned_sale_id`);
