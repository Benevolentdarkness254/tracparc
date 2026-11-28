DROP FUNCTION IF EXISTS public_position(text);
DROP VIEW IF EXISTS parcel_milestones;
DROP VIEW IF EXISTS vehicle_manifest;
DROP TABLE IF EXISTS vehicle_positions;
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_id_sacco_uq;