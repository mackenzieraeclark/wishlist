// The edge function can only import from supabase/functions, so the parser is copied there.
// Run: npm run gen:shared   (a test fails if the copy drifts)
import { copyFileSync } from 'node:fs';
copyFileSync(new URL('../src/lib/linkPreview.ts', import.meta.url), new URL('../supabase/functions/_shared/linkPreview.ts', import.meta.url));
