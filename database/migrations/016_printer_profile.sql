ALTER TABLE assets ADD COLUMN printer_profile jsonb
  CHECK (printer_profile IS NULL OR jsonb_typeof(printer_profile) = 'object');
