import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: NextRequest) {
  try {
    const { userId, newPassword, accessToken } = await req.json();

    if (!userId || !newPassword || !accessToken) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // Verify the caller from their access token
    const { data: callerAuth, error: callerError } = await supabaseAdmin.auth.getUser(accessToken);
    if (callerError || !callerAuth?.user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { data: caller } = await supabaseAdmin
      .from('user_profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', callerAuth.user.id)
      .maybeSingle();

    if (!caller || caller.role !== 'System Admin' || caller.is_active === false) {
      return NextResponse.json({ error: 'Only a System Admin can reset user passwords' }, { status: 403 });
    }

    const { data: target } = await supabaseAdmin
      .from('user_profiles')
      .select('id, email, full_name, role')
      .eq('id', userId)
      .maybeSingle();

    if (!target) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const { error: updateAuthError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: newPassword,
    });
    if (updateAuthError) {
      return NextResponse.json({ error: updateAuthError.message }, { status: 400 });
    }

    const { error: profileError } = await supabaseAdmin
      .from('user_profiles')
      .update({ is_temp_password: true, generated_password: newPassword })
      .eq('id', userId);
    if (profileError) {
      return NextResponse.json({ error: `Password reset but profile update failed: ${profileError.message}` }, { status: 500 });
    }

    const callerName = caller.full_name || caller.email;
    await supabaseAdmin.from('account_activity_log').insert({
      actor_id: caller.id,
      actor_name: callerName,
      actor_role: caller.role,
      performed_by_name: callerName,
      performed_by_email: caller.email,
      action_type: 'password_reset',
      target_user_id: target.id,
      target_user_name: target.full_name || '',
      target_user_email: target.email || '',
      details: {
        message: 'Password reset by System Admin. User must change it at next login.',
      },
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
