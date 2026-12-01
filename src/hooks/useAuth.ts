import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { retryRead } from "@/integrations/supabase/retryRead";
import type { Session } from "@supabase/supabase-js";
import { isCashPaymentMode } from "@/utils/paymentMode";

export type AppRole = "admin" | "front_desk" | "housekeeping" | "manager" | "account";

interface Permissions {
  userId: string | undefined;
  roles: AppRole[];
  menuPermissions: string[];
  status: "loading" | "ready" | "error";
}

const emptyPermissions: Permissions = {
  userId: undefined,
  roles: [],
  menuPermissions: [],
  status: "loading",
};

export function useAuth() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [permissions, setPermissions] = useState(emptyPermissions);
  const permissionRequest = useRef(0);
  const user = session?.user ?? null;
  const userId = user?.id;
  const currentPermissions = permissions.userId === userId ? permissions : emptyPermissions;
  const { roles, menuPermissions, status } = currentPermissions;

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => setSession(nextSession)
    );
    return () => subscription.unsubscribe();
  }, []);

  const refreshPermissions = useCallback(async () => {
    if (!userId) {
      setPermissions(emptyPermissions);
      return;
    }
    const request = ++permissionRequest.current;
    setPermissions({ ...emptyPermissions, userId });
    try {
      const [roleResult, menuResult] = await Promise.all([
        retryRead(() => supabase.from("user_roles").select("role").eq("user_id", userId)),
        retryRead(() => supabase.from("user_menu_permissions").select("menu_key").eq("user_id", userId)),
      ]);
      if (request !== permissionRequest.current) return;
      const error = roleResult.error || menuResult.error;
      if (error) throw error;
      setPermissions({
        userId,
        roles: (roleResult.data ?? []).map((row) => row.role as AppRole),
        menuPermissions: (menuResult.data ?? []).map((row) => row.menu_key),
        status: "ready",
      });
    } catch (error) {
      if (request !== permissionRequest.current) return;
      console.error("Failed to load user permissions", error);
      setPermissions({ ...emptyPermissions, userId, status: "error" });
    }
  }, [userId]);

  useEffect(() => {
    // Run permission queries outside the auth callback so they can access the session.
    void refreshPermissions();
    return () => {
      permissionRequest.current++;
    };
  }, [refreshPermissions]);

  const hasRole = useCallback(
    (role: AppRole) => roles.includes(role),
    [roles]
  );

  const hasAnyRole = useCallback(
    (requiredRoles: AppRole[]) => requiredRoles.some((role) => roles.includes(role)),
    [roles]
  );

  const isAdmin = useCallback(
    () => roles.includes("admin"),
    [roles]
  );

  const isAccount = useCallback(
    () => roles.includes("account"),
    [roles]
  );

  const hasMenuAccess = useCallback(
    (menuKey: string) => {
      // Admin has access to all menus
      if (roles.includes("admin")) return true;
      // Account users: strictly filtered by assigned permissions
      return menuPermissions.includes(menuKey);
    },
    [roles, menuPermissions]
  );


  const canApprovePayment = useCallback(
    (paymentMode: string, cityName?: string | null) => {
      if (roles.includes("admin")) return true;
      if (roles.includes("account")) {
        // Account can approve all payments except cash where the city is Delhi
        const isCash = isCashPaymentMode(paymentMode);
        const isDelhi = (cityName || "").toLowerCase() === "delhi";
        return !(isCash && isDelhi);
      }
      return false;
    },
    [roles]
  );

  return {
    user,
    session: session ?? null,
    roles,
    menuPermissions,
    loading: session === undefined || (!!userId && status === "loading"),
    permissionsError: !!userId && status === "error",
    hasRole,
    hasAnyRole,
    isAdmin,
    isAccount,
    hasMenuAccess,
    canApprovePayment,
    refreshPermissions,
  };
}
