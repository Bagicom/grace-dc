import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const ALLOWED_ROLES = ["pastor", "tribe_leader", "dc_leader", "dc_assistant"] as const;
const ALLOWED_CHURCH_TITLES = ["Главный пастор", "Старший пастор", "Пастор", "Проповедник", "Пресвитер", "Диакон"] as const;

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json(
      { error: "На сервере не настроен SUPABASE_SERVICE_ROLE_KEY в .env.local." },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization");
  const token = authHeader?.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return NextResponse.json({ error: "Отсутствует токен авторизации." }, { status: 401 });
  }

  // Проверяем, что запрос делает именно пользователь с ролью pastor
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const {
    data: { user: caller },
    error: callerError,
  } = await callerClient.auth.getUser();

  if (callerError || !caller) {
    return NextResponse.json({ error: "Сессия недействительна." }, { status: 401 });
  }

  const { data: callerProfile } = await callerClient
    .from("profiles")
    .select("role")
    .eq("id", caller.id)
    .single();

  if (callerProfile?.role !== "pastor") {
    return NextResponse.json(
      { error: "Создавать новых пользователей может только пастор." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const fullName = String(body.full_name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const role = String(body.role ?? "dc_leader");
  const rawChurchTitle = body.church_title ? String(body.church_title).trim() : null;
  const churchTitle = rawChurchTitle && ALLOWED_CHURCH_TITLES.includes(rawChurchTitle as (typeof ALLOWED_CHURCH_TITLES)[number]) ? rawChurchTitle : null;

  if (!fullName || !email || password.length < 6) {
    return NextResponse.json(
      { error: "Укажите имя, email и пароль (не менее 6 символов)." },
      { status: 400 }
    );
  }

  if (!ALLOWED_ROLES.includes(role as (typeof ALLOWED_ROLES)[number])) {
    return NextResponse.json({ error: "Недопустимая роль пользователя." }, { status: 400 });
  }

  // Создаём аккаунт через Service Role Admin API
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: createdData, error: createError } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

  if (createError || !createdData.user) {
    return NextResponse.json(
      { error: createError?.message ?? "Не удалось создать аккаунт в Auth." },
      { status: 400 }
    );
  }

  const { error: profileError } = await adminClient
    .from("profiles")
    .upsert(
      {
        id: createdData.user.id,
        full_name: fullName,
        role,
        church_title: churchTitle,
      },
      { onConflict: "id" }
    );

  if (profileError) {
    return NextResponse.json(
      { error: `Аккаунт создан, но профиль не сохранился: ${profileError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    user: {
      id: createdData.user.id,
      full_name: fullName,
      email,
      role,
    },
  });
}


export async function DELETE(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json(
      { error: "На сервере не настроен SUPABASE_SERVICE_ROLE_KEY в .env.local." },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization");
  const token = authHeader?.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return NextResponse.json({ error: "Отсутствует токен авторизации." }, { status: 401 });
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const {
    data: { user: caller },
    error: callerError,
  } = await callerClient.auth.getUser();

  if (callerError || !caller) {
    return NextResponse.json({ error: "Сессия недействительна." }, { status: 401 });
  }

  const { data: callerProfile } = await callerClient
    .from("profiles")
    .select("role")
    .eq("id", caller.id)
    .single();

  if (callerProfile?.role !== "pastor") {
    return NextResponse.json(
      { error: "Удалять пользователей может только пастор." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const targetUserId = String(body.user_id ?? "").trim();

  if (!targetUserId) {
    return NextResponse.json({ error: "Не указан ID пользователя." }, { status: 400 });
  }

  if (targetUserId === caller.id) {
    return NextResponse.json({ error: "Нельзя удалить собственный аккаунт." }, { status: 400 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  await adminClient.from("profiles").delete().eq("id", targetUserId);
  const { error: deleteAuthError } = await adminClient.auth.admin.deleteUser(targetUserId);

  if (deleteAuthError) {
    return NextResponse.json(
      { error: `Ошибка удаления из Auth: ${deleteAuthError.message}` },
      { status: 400 }
    );
  }

  return NextResponse.json({ success: true });
}
