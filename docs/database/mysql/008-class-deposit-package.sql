-- Additive selected_package_id on classYearbook for package selection at deposit step
ALTER TABLE `classYearbook`
  ADD COLUMN `selected_package_id` BIGINT UNSIGNED NULL AFTER `deposit_date`,
  ADD KEY `ix_class_selected_package` (`selected_package_id`);
