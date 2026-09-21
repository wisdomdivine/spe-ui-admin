-- Add voter_auth_type to elections and guest_elections
-- Allowed values: 'matric' (default) or 'email'

ALTER TABLE elections 
ADD COLUMN IF NOT EXISTS voter_auth_type TEXT NOT NULL DEFAULT 'matric';

ALTER TABLE guest_elections 
ADD COLUMN IF NOT EXISTS voter_auth_type TEXT NOT NULL DEFAULT 'matric';
