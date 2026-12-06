CREATE TABLE IF NOT EXISTS research_leads (
  id INTEGER PRIMARY KEY,
  address TEXT NOT NULL,
  address_key TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL CHECK (length(state) = 2),
  zip TEXT NOT NULL CHECK (length(zip) = 5),
  property_type TEXT NOT NULL CHECK (property_type IN ('house', 'land', 'other')),
  asking_price REAL CHECK (asking_price > 0),
  source_url TEXT NOT NULL,
  notes TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'underwriting', 'hold', 'archived')),
  updated_at INTEGER NOT NULL,
  UNIQUE (state, zip, address_key)
);
