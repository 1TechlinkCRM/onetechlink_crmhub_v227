import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const DEMO_USERS: Array<{ email: string; password: string; full_name: string; role: string; brand?: string }> = [
  {
    email: 'admin@1techlink.ng',
    password: 'Admin@1234',
    full_name: 'Adaeze Okonkwo',
    role: 'CRM Admin',
  },
  {
    email: 'marketing@1techlink.ng',
    password: 'Marketing@1234',
    full_name: 'Chidinma Eze',
    role: 'Digital Marketing',
  },
  {
    email: 'head.marketing@1techlink.ng',
    password: 'HeadMkt@1234',
    full_name: 'Tolu Adesanya',
    role: 'Head of Digital Media',
  },
  {
    email: 'support@1techlink.ng',
    password: 'Support@1234',
    full_name: 'Ngozi Eze',
    role: 'Customer Support 1Tech Academy',
    brand: '1Tech Academy',
  },
  {
    email: 'support2@1techlink.ng',
    password: 'Support@1234',
    full_name: 'Emeka Obi',
    role: 'Customer Support Qwikkie',
    brand: 'Qwikkie',
  },
  {
    email: 'bdm@1techlink.ng',
    password: 'BDM@1234',
    full_name: 'Rotimi Adeyemi',
    role: 'BDM 1Tech Academy',
    brand: '1Tech Academy',
  },
  {
    email: 'bamoral@gmail.com',
    password: 'BDM@1234',
    full_name: 'Bamoral',
    role: 'BDM Qwikkie',
    brand: 'Qwikkie',
  },
  {
    email: 'sysadmin@1techlink.ng',
    password: 'SysAdmin@1234',
    full_name: 'System Administrator',
    role: 'System Admin',
  },
  {
    email: 'head.customersupport@1techlink.ng',
    password: 'HeadCS@1234',
    full_name: 'Amaka Okafor',
    role: 'Head of Customer Support',
  },
  {
    email: 'socialmedia.manager@1techlink.ng',
    password: 'SocialMgr@1234',
    full_name: 'Bola Adewale',
    role: 'Social Media Manager',
  },
];

function getDepartment(role: string): string | undefined {
  if (role.startsWith('Customer Support')) return 'Support';
  if (role === 'Head of Customer Support') return 'Support';
  if (role === 'Head of Digital Media' || role === 'Digital Marketing') return 'Digital Marketing';
  if (role === 'Social Media Manager') return 'Digital Marketing';
  if (role === 'System Admin') return 'Administration';
  return undefined;
}

export async function POST() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: 'Missing SUPABASE_SERVICE_ROLE_KEY environment variable. Please add it to your .env file.' },
      { status: 500 }
    );
  }

  // Create admin client with service role key
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // Fetch all existing users once (not inside the loop)
  const { data: existingUsersData } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
  const existingUsers = existingUsersData?.users || [];

  const results: { email: string; status: string; message?: string }[] = [];

  for (const demoUser of DEMO_USERS) {
    try {
      const existingUser = existingUsers.find((u) => u.email === demoUser.email);
      let userId: string;

      if (existingUser) {
        // User exists — update password, confirm email, and refresh metadata
        const { data: updatedUser, error: updateError } = await adminClient.auth.admin.updateUserById(
          existingUser.id,
          {
            password: demoUser.password,
            email_confirm: true,
            ban_duration: 'none',
            user_metadata: {
              full_name: demoUser.full_name,
              role: demoUser.role,
            },
          }
        );

        if (updateError) {
          results.push({ email: demoUser.email, status: 'error', message: updateError.message });
          continue;
        }

        userId = updatedUser.user.id;
        results.push({ email: demoUser.email, status: 'updated' });
      } else {
        // User does not exist — create via Admin API (no email confirmation needed)
        const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
          email: demoUser.email,
          password: demoUser.password,
          email_confirm: true,
          user_metadata: {
            full_name: demoUser.full_name,
            role: demoUser.role,
          },
        });

        if (createError) {
          results.push({ email: demoUser.email, status: 'error', message: createError.message });
          continue;
        }

        userId = newUser.user.id;
        results.push({ email: demoUser.email, status: 'created' });
      }

      // Build profile payload
      const profilePayload: Record<string, unknown> = {
        id: userId,
        email: demoUser.email,
        full_name: demoUser.full_name,
        role: demoUser.role,
        department: getDepartment(demoUser.role),
        is_active: true,
      };
      if (demoUser.brand) profilePayload.brand = demoUser.brand;

      // Upsert profile into user_profiles
      const { error: profileError } = await adminClient
        .from('user_profiles')
        .upsert(profilePayload, { onConflict: 'id' });

      if (profileError) {
        // If the error is an invalid enum value (code 22P02), retry without the role field
        const isEnumError =
          profileError.code === '22P02' || (profileError.message ||'').toLowerCase().includes('invalid input value for enum');

        if (isEnumError) {
          const { role: _omitted, ...payloadWithoutRole } = profilePayload as any;
          const { error: retryError } = await adminClient
            .from('user_profiles')
            .upsert(payloadWithoutRole, { onConflict: 'id' });

          if (retryError) {
            const last = results[results.length - 1];
            last.status = 'error';
            last.message = `Auth OK but profile upsert failed: ${retryError.message} (code: ${retryError.code})`;
          } else {
            const last = results[results.length - 1];
            last.message = `Profile created without role (enum value not yet in DB — run the pending migration to complete setup)`;
          }
        } else {
          const last = results[results.length - 1];
          last.status = 'error';
          last.message = `Auth OK but profile upsert failed: ${profileError.message} (code: ${profileError.code})`;
        }
      }
    } catch (err: any) {
      results.push({ email: demoUser.email, status: 'error', message: err?.message || 'Unknown error' });
    }
  }

  const hasErrors = results.some((r) => r.status === 'error');
  return NextResponse.json(
    { success: !hasErrors, results },
    { status: hasErrors ? 207 : 200 }
  );
}
