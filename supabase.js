import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://afbquzqxypkrxhjganov.supabase.co';
const SUPABASE_KEY = 'sb_publishable_hjrhKC-r8TK4qon1BJR-ww_AGYJNCZ9';

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);