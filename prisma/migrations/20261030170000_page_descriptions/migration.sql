-- Add optional page descriptions and preserve them in edit history.
ALTER TABLE `Page` ADD COLUMN `description` VARCHAR(500) NULL;
ALTER TABLE `Edit` ADD COLUMN `description` VARCHAR(500) NULL;
