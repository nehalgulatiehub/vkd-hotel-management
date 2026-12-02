// Run with @electric-sql/pglite installed, or set PGLITE_TEST_MODULE to its
// dist/index.js file URL. This isolated Postgres fixture never contacts Supabase.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { canManagePayment } from "../src/utils/paymentPermissions.ts";
const { PGlite } = await import(process.env.PGLITE_TEST_MODULE || "@electric-sql/pglite");

test("payment controls are available to admins and to the creator while pending", () => {
  const ownPayment = { created_by: "me", approval_status: "pending" };
  assert.equal(canManagePayment(ownPayment, "me", false), true);
  assert.equal(canManagePayment(ownPayment, "another-user", false), false);
  for (const status of ["approved", "rejected", null]) {
    assert.equal(canManagePayment({ ...ownPayment, approval_status: status }, "me", false), false);
    assert.equal(canManagePayment({ ...ownPayment, approval_status: status }, "admin", true), true);
  }
  assert.equal(canManagePayment(ownPayment, undefined, true), false);
});

test("the database protects approved payments and permits safe corrections to owned pending payments", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE SCHEMA auth;
      CREATE ROLE authenticated;
      CREATE TYPE public.app_role AS ENUM ('admin', 'account', 'manager', 'front_desk');
      CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        $$SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS
        $$SELECT current_setting('request.jwt.claim.role', true)$$;
      CREATE FUNCTION public.has_role(id uuid, requested public.app_role) RETURNS boolean LANGUAGE sql AS
        $$SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = id AND role = requested)$$;
      CREATE TABLE public.payments(id integer PRIMARY KEY, amount numeric, payment_mode text, payment_date date,
        notes text, booking_id uuid, hotel_id uuid, city_id uuid, payment_type text, reference_number text,
        created_by uuid, approval_status text, approved_by uuid, approved_at timestamptz, updated_at timestamptz);
      ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
      CREATE POLICY legacy_staff_access ON public.payments FOR ALL TO authenticated USING (true) WITH CHECK (true);
      GRANT USAGE ON SCHEMA public, auth TO authenticated;
      GRANT SELECT ON public.user_roles TO authenticated;
      GRANT ALL ON public.payments TO authenticated;
      INSERT INTO public.payments(id, amount, payment_mode, created_by, approval_status) VALUES
        (1, 15225, 'upi', '00000000-0000-0000-0000-000000000004', 'pending'),
        (2, 200, 'upi', '00000000-0000-0000-0000-000000000004', 'pending'),
        (3, 300, 'upi', '00000000-0000-0000-0000-000000000002', 'pending');
      INSERT INTO public.user_roles VALUES
        ('00000000-0000-0000-0000-000000000001', 'admin'),
        ('00000000-0000-0000-0000-000000000002', 'account'),
        ('00000000-0000-0000-0000-000000000003', 'manager'),
        ('00000000-0000-0000-0000-000000000004', 'front_desk');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261130115752_admin_only_payment_edits.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/20261201110111_allow_admin_to_manage_approved_payments.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/20261202063326_allow_owners_to_manage_pending_payments.sql", import.meta.url), "utf8"));
    await db.exec("SET ROLE authenticated; SET request.jwt.claim.role = 'authenticated';");
    for (const suffix of [2, 3, 5]) {
      await db.exec(`SET request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000${suffix}';`);
      assert.equal((await db.query("SELECT amount FROM public.payments WHERE id = 1")).rows[0].amount, "15225");
      for (const change of ["amount = 1", "payment_mode = 'cash'", "notes = 'changed'", "payment_date = '2026-11-30'",
        "hotel_id = '00000000-0000-0000-0000-000000000099'", "booking_id = null, payment_type = 'hotel_direct'",
        "approval_status = 'approved', amount = 1", "created_by = '00000000-0000-0000-0000-000000000001'"]) {
        await assert.rejects(db.exec(`UPDATE public.payments SET ${change} WHERE id = 1`), e => e.code === '42501');
      }
      assert.equal((await db.query("DELETE FROM public.payments WHERE id = 1 RETURNING id")).rows.length, 0);
    }
    await db.exec("SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';");
    assert.deepEqual((await db.query("UPDATE public.payments SET amount = 11500, payment_mode = 'Cash in Bank' WHERE id = 1 RETURNING amount, approval_status")).rows,
      [{ amount: "11500", approval_status: "pending" }]);
    assert.equal((await db.query("DELETE FROM public.payments WHERE id = 2 RETURNING id")).rows.length, 1);
    for (const change of ["created_by = null", "payment_type = 'hotel_direct'", "approved_at = now()", "approval_status = 'approved'"]) {
      await assert.rejects(db.exec(`UPDATE public.payments SET ${change} WHERE id = 1`), e => e.code === "42501");
    }
    await db.exec("SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';");
    await assert.rejects(db.exec("UPDATE public.payments SET amount = 1, approval_status = 'approved', approved_by = auth.uid() WHERE id = 3"), e => e.code === "42501");
    await db.exec("UPDATE public.payments SET approval_status = 'approved', approved_by = auth.uid(), approved_at = now() WHERE id IN (1, 3);");
    await assert.rejects(db.exec("UPDATE public.payments SET approval_status = 'pending', approved_by = null, approved_at = null WHERE id = 3"), e => e.code === "42501");
    for (const suffix of [2, 3, 4, 5]) {
      await db.exec(`SET request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000${suffix}';`);
      await assert.rejects(db.exec("UPDATE public.payments SET amount = 1 WHERE id = 1"), e => e.code === '42501');
      await assert.rejects(db.exec("UPDATE public.payments SET amount = 1, approval_status = 'pending' WHERE id = 1"), e => e.code === '42501');
      assert.equal((await db.query("DELETE FROM public.payments WHERE id = 1 RETURNING id")).rows.length, 0);
    }
    await db.exec("SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';");
    const { rows: [edited] } = await db.query("UPDATE public.payments SET amount = 150 WHERE id = 1 RETURNING amount, approval_status");
    assert.deepEqual(edited, { amount: "150", approval_status: "approved" });
    assert.equal((await db.query("DELETE FROM public.payments WHERE id = 1 RETURNING id")).rows.length, 1);
  } finally { await db.close(); }
});
