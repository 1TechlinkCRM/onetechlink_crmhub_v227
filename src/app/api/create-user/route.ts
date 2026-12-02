import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const MANAGER_ROLES = ['System Admin', 'CRM Admin'];

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function resolveCaller(supabaseAdmin: ReturnType<typeof getAdminClient>, accessToken?: string) {
  if (!accessToken) return null;
  const { data: callerAuth, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !callerAuth?.user) return null;
  const { data: caller } = await supabaseAdmin
    .from('user_profiles')
    .select('id, email, full_name, role, is_active')
    .eq('id', callerAuth.user.id)
    .maybeSingle();
  if (!caller || caller.is_active === false || !MANAGER_ROLES.includes(caller.role)) return null;
  return caller;
}

export async function POST(req: NextRequest) {
  try {
    const { username, email, tempPassword, role, brand, department, accessToken } = await req.json();

    if (!email || !tempPassword || !role || !brand) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const supabaseAdmin = getAdminClient();

    const caller = await resolveCaller(supabaseAdmin, accessToken);
    if (!caller) {
      return NextResponse.json({ error: 'Not authorized to create user accounts' }, { status: 403 });
    }

    // Create the auth user
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: {
        full_name: username,
        role,
      },
    });

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 });
    }

    const userId = authData.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'User created but no ID returned' }, { status: 500 });
    }

    // Upsert user_profile with role, brand, department and temp password flag
    const { error: profileError } = await supabaseAdmin
      .from('user_profiles')
      .upsert({
        id: userId,
        email,
        full_name: username,
        role,
        brand,
        department: department || null,
        is_temp_password: true,
        is_active: true,
        generated_password: tempPassword,
      });

    if (profileError) {
      // Attempt cleanup
      await supabaseAdmin.auth.admin.deleteUser(userId);
      return NextResponse.json({ error: `Profile creation failed: ${profileError.message}` }, { status: 500 });
    }

    const callerName = caller.full_name || caller.email;
    await supabaseAdmin.from('account_activity_log').insert({
      actor_id: caller.id,
      actor_name: callerName,
      actor_role: caller.role,
      performed_by_name: callerName,
      performed_by_email: caller.email,
      action_type: 'account_created',
      target_user_id: userId,
      target_user_name: username || '',
      target_user_email: email,
      details: {
        message: `Account created with role: ${role}`,
        role,
        brand,
        department: department || null,
      },
    });

    return NextResponse.json({
      success: true,
      user: { id: userId, email, full_name: username, role, brand, department: department || null },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { userId, accessToken } = await req.json();

    if (!userId) {
      return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
    }

    const supabaseAdmin = getAdminClient();

    const caller = await resolveCaller(supabaseAdmin, accessToken);
    if (!caller) {
      return NextResponse.json({ error: 'Not authorized to delete user accounts' }, { status: 403 });
    }

    const { data: target } = await supabaseAdmin
      .from('user_profiles')
      .select('id, email, full_name, role')
      .eq('id', userId)
      .maybeSingle();

    // Delete from user_profiles first (audit trigger skips logging for service-role deletes)
    await supabaseAdmin.from('user_profiles').delete().eq('id', userId);

    // Delete the auth user
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 400 });
    }

    const callerName = caller.full_name || caller.email;
    await supabaseAdmin.from('account_activity_log').insert({
      actor_id: caller.id,
      actor_name: callerName,
      actor_role: caller.role,
      performed_by_name: callerName,
      performed_by_email: caller.email,
      action_type: 'account_deleted',
      target_user_id: null,
      target_user_name: target?.full_name || '',
      target_user_email: target?.email || '',
      details: {
        message: 'Account deleted',
        role: target?.role || null,
        deleted_user_id: userId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
