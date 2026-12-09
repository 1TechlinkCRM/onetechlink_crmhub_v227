import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: 'Missing Supabase credentials' }, { status: 500 });
  }

  const projectRef = supabaseUrl.replace('https://', '').split('.')[0];

  // The migration SQL from 20261008150000_add_head_of_support_role.sql
  const migrationSQL = `DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Head of Support'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'Head of Support';
  END IF;
END $$;

COMMENT ON TABLE public.user_profiles IS
  'CRM user profiles. Demo accounts: admin@1techlink.ng (CRM Admin), bdm@1techlink.ng (BDM 1Tech Academy), bamoral@gmail.com (BDM Qwikkie), project.manager@1techlink.ng (Project Manager), support@1techlink.ng (Customer Support), marketing@1techlink.ng (Digital Marketing), head.marketing@1techlink.ng (Head of Digital Marketing), head.support@1techlink.ng (Head of Support)';`;

  // Try Supabase's pg proxy endpoint
  const endpoints = [
    `https://${projectRef}.supabase.co/pg/query`,
    `${supabaseUrl}/pg/query`,
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
  ];

  const results: Record<string, unknown>[] = [];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({ query: migrationSQL }),
      });
      const text = await res.text();
      results.push({ endpoint, status: res.status, response: text.substring(0, 200) });
      if (res.ok) {
        return NextResponse.json({
          success: true,
          message: 'Migration applied successfully via ' + endpoint,
          result: text,
        });
      }
    } catch (e: unknown) {
      results.push({ endpoint, error: e instanceof Error ? e.message : String(e) });
    }
  }

  return NextResponse.json({ tried: results }, { status: 500 });
}
