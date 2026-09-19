import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { revokeSession } from "@/lib/session-invalidator";

/**
 * PUT /api/admin/[id] - update admin role
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || session.role !== "dev") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const { role } = await req.json();

    const { data, error } = await supabase
      .from("admin_users")
      .update({ role })
      .eq("id", id)
      .select("id, email, role, created_at")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Invalidate session in realtime so role change takes effect immediately
    await revokeSession(id, "role_changed");

    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/[id] - change admin password or update properties
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || session.role !== "dev") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const { password, role } = body;

    const updates: Record<string, any> = {};

    if (typeof password === "string") {
      if (password.length < 6) {
        return NextResponse.json(
          { error: "Password must be at least 6 characters" },
          { status: 400 }
        );
      }
      updates.password_hash = await bcrypt.hash(password, 12);
    }

    if (role) {
      updates.role = role;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No update fields provided" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("admin_users")
      .update(updates)
      .eq("id", id)
      .select("id, email, role, created_at")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Realtime session invalidator:
    // If password was changed, immediately terminate all active sessions for this account!
    if (updates.password_hash) {
      await revokeSession(id, "password_changed");
    } else if (updates.role) {
      await revokeSession(id, "role_changed");
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/[id] - remove admin user
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || session.role !== "dev") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;

    const { error } = await supabase
      .from("admin_users")
      .delete()
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Realtime session invalidator:
    // Immediately terminate all active sessions for this deleted account!
    await revokeSession(id, "deleted");

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

