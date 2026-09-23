-- Migration: Add category_status JSONB column to organizers
-- Date: 2025
-- Purpose: Persist category status as JSONB instead of separate columns

-- Add category_status column if not exists
ALTER TABLE organizers ADD COLUMN IF NOT EXISTS category_status JSONB DEFAULT '{}';

-- Migrate existing data from separate columns
UPDATE organizers 
SET category_status = jsonb_build_object(
    'events', COALESCE(NULLIF(event_status, ''), 'not_applied'),
    'play', COALESCE(NULLIF(play_status, ''), 'not_applied'),
    'dining', COALESCE(NULLIF(dining_status, ''), 'not_applied')
)
WHERE category_status IS NULL OR category_status = '{}';

-- Create index for better query performance
CREATE INDEX IF NOT EXISTS idx_organizers_category_status ON organizers USING GIN (category_status);

-- Note: After verification, old columns can be dropped:
-- ALTER TABLE organizers DROP COLUMN IF EXISTS event_status;
-- ALTER TABLE organizers DROP COLUMN IF EXISTS play_status;
-- ALTER TABLE organizers DROP COLUMN IF EXISTS dining_status;
