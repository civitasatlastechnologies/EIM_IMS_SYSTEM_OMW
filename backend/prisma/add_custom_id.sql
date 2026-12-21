-- Migration: add custom_id to raw_materials and finished_products
ALTER TABLE raw_materials     ADD COLUMN IF NOT EXISTS custom_id VARCHAR(60) UNIQUE;
ALTER TABLE finished_products ADD COLUMN IF NOT EXISTS custom_id VARCHAR(60) UNIQUE;
