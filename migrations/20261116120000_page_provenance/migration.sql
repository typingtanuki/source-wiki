-- Add optional source provenance and retain it in page edit history.
ALTER TABLE `Page` ADD COLUMN `sourcePaths` LONGTEXT NULL;
ALTER TABLE `Page` ADD COLUMN `sourceRevision` VARCHAR(64) NULL;
ALTER TABLE `Page` ADD COLUMN `verifiedAt` DATETIME(3) NULL;
ALTER TABLE `Edit` ADD COLUMN `sourcePaths` LONGTEXT NULL;
ALTER TABLE `Edit` ADD COLUMN `sourceRevision` VARCHAR(64) NULL;
ALTER TABLE `Edit` ADD COLUMN `verifiedAt` DATETIME(3) NULL;
