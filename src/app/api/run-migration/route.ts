import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse?.json({ error: 'Missing Supabase credentials' }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Check if the migration has been applied by calling the verification function
  const { data: migrationApplied, error: verifyError } = await supabase?.rpc('head_of_support_migration_applied');

  if (!verifyError) {
    if (migrationApplied === true) {
      return NextResponse?.json({
        success: true,
        message: 'Migration 20261008150000_add_head_of_support_role is APPLIED — Head of Support enum value exists in the database.',
        enumExists: true,
      });
    } else {
      return NextResponse?.json({
        success: false,
        message: 'Migration helper function exists but Head of Support enum value is still missing.',
        enumExists: false,
      }, { status: 500 });
    }
  }

  // Verification function not found — migration hasn't been applied yet
  // Check if enum already exists by trying to query with that role
  const { data: existingProfiles, error: enumError } = await supabase?.from('user_profiles')?.select('id, role')?.eq('role', 'Head of Support')?.limit(5);

  if (!enumError) {
    return NextResponse?.json({
      success: true,
      message: 'Head of Support enum value already exists in the database (verified via query)',
      existingProfiles: existingProfiles?.length ?? 0,
    });
  }

  return NextResponse?.json({
    success: false,
    verifyError: verifyError?.message,
    enumError: enumError?.message,
    status: 'PENDING — Migration 20261008150002_create_migration_helper_fn.sql has been added to supabase/migrations/ and will be applied by the platform on next migration run.',
  }, { status: 500 });
}

export async function GET() {
  return POST();
}
