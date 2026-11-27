ALTER TABLE assets
  ADD COLUMN network_profile jsonb CHECK (network_profile IS NULL OR jsonb_typeof(network_profile) = 'object'),
  ADD COLUMN surveillance_profile jsonb CHECK (surveillance_profile IS NULL OR jsonb_typeof(surveillance_profile) = 'object');
