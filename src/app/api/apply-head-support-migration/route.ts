import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse?.json({ error: 'Missing Supabase credentials' }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Check if migration was applied via the verification function
  const { data: migrationApplied, error: verifyError } = await supabase?.rpc('head_of_support_migration_applied');

  if (!verifyError) {
    if (migrationApplied === true) {
      return NextResponse?.json({
        success: true,
        message: 'APPLIED: Head of Support enum value exists in the database.',
        enumExists: true,
      });
    } else {
      return NextResponse?.json({
        success: false,
        message: 'Verification function exists but Head of Support enum value is missing.',
        enumExists: false,
      }, { status: 500 });
    }
  }

  // Check if enum already exists by querying user_profiles
  const { data: existingProfiles, error: enumError } = await supabase?.from('user_profiles')?.select('id, role')?.eq('role', 'Head of Support')?.limit(5);

  if (!enumError) {
    return NextResponse?.json({
      success: true,
      message: 'Head of Support enum value already exists (verified via query)',
      existingProfiles: existingProfiles?.length ?? 0,
    });
  }

  return NextResponse?.json({
    success: false,
    verifyError: verifyError?.message,
    enumError: enumError?.message,
    status: 'PENDING — Migration 20261008150002_create_migration_helper_fn.sql is in supabase/migrations/ and will be applied by the platform.',
    migrationSQL: 'supabase/migrations/20261008150000_add_head_of_support_role.sql',
  }, { status: 500 });
}
