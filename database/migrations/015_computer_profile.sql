ALTER TABLE assets ADD COLUMN computer_profile jsonb
  CHECK (computer_profile IS NULL OR jsonb_typeof(computer_profile) = 'object');
