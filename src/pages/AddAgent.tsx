import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthContext } from "@/contexts/AuthContext";
import { useProfilesMap } from "@/hooks/useProfilesMap";
import { LegacyFormPanel } from "@/components/legacy/LegacyFormPanel";
import type { Database } from "@/integrations/supabase/types";

export default function AddAgent() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit");
  const isEditMode = !!editId;
  const { user, isAdmin, isAccount } = useAuthContext();
  const canReassign = isAdmin() || isAccount();
  const { profiles, profilesMap } = useProfilesMap();

  const [cities, setCities] = useState<Database["public"]["Tables"]["cities"]["Row"][]>([]);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    city_id: "",
    commission_rate: 0,
    notes: "", // Used for Contact Person with Contact Details
    created_by: "",
  });

  useEffect(() => {
    fetchCities();
    if (editId) {
      fetchAgentData(editId);
    }
  }, [editId]);

  const fetchCities = async () => {
    const { data } = await supabase.from("cities").select("*").order("name");
    setCities(data || []);
  };

  const fetchAgentData = async (id: string) => {
    const { data, error } = await supabase.from("agents").select("*").eq("id", id).single();
    if (data && !error) {
      setFormData({
        name: data.name || "",
        email: data.email || "",
        phone: data.phone || "",
        address: data.address || "",
        city_id: data.city_id || "",
        commission_rate: data.commission_rate || 0,
        notes: data.notes || "",
        created_by: data.created_by || "",
      });
    } else {
      toast.error("Failed to load agent data");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!user?.id) { toast.error("Please sign in again"); return; }
    setSaving(true);
    
    // Prepare data, converting empty strings to null for UUID fields
    const submitData: Database["public"]["Tables"]["agents"]["Insert"] = {
      ...formData,
      city_id: formData.city_id || null,
    };
    if (!canReassign || !submitData.created_by) {
      delete submitData.created_by;
    }
    
    
    if (isEditMode && editId) {
      const { error } = await supabase.from("agents").update(submitData).eq("id", editId).select("id").single();
      if (error) {
        console.error("Update error:", error);
        toast.error("Error updating agent");
      } else {
        toast.success("Agent updated successfully");
        navigate("/agents");
      }
    } else {
      submitData.created_by = (canReassign && formData.created_by) || user?.id;
      const { error } = await supabase.from("agents").insert([submitData]);
      if (error) {
        console.error("Insert error:", error);
        toast.error("Error adding agent");
      } else {
        toast.success("Agent added successfully");
        navigate("/agents");
      }
    }
    setSaving(false);
  };

  const handleReset = () => {
    setFormData({
      name: "",
      email: "",
      phone: "",
      address: "",
      city_id: "",
      commission_rate: 0,
      notes: "",
      created_by: "",
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <Header title={isEditMode ? "Edit Agent" : "Add Agent"} />
      <main className="p-4">
        <LegacyFormPanel title={isEditMode ? "Edit Agent" : "Add Agent"} rightSlot={<span className="text-white/80 text-xs">* - Required fields</span>}>
            <form onSubmit={handleSubmit} className="agent-form max-w-xl mx-auto space-y-4">
              {/* Agent Name */}
              <div className="flex items-center gap-2">
                <Label htmlFor="name" className="w-56 text-right text-xs whitespace-nowrap">Agent Name :</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                  className="bg-white flex-1"
                />
                <span className="agent-form-suffix text-red-500">*</span>
              </div>

              {/* Email(s) */}
              <div className="flex items-start gap-2">
                <Label htmlFor="email" className="w-56 text-right text-xs whitespace-nowrap pt-2">Email(s) :</Label>
                <div className="flex-1">
                  <Textarea
                    id="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="bg-white"
                    rows={3}
                  />
                  <span className="text-xs text-muted-foreground">(Please enter every email in new line)</span>
                </div>
              </div>

              {/* Commission */}
              <div className="flex items-center gap-2">
                <Label htmlFor="commission_rate" className="w-56 text-right text-xs whitespace-nowrap">Commission :</Label>
                <Input
                  id="commission_rate"
                  type="number"
                  step="0.01"
                  value={formData.commission_rate || ""}
                  onChange={(e) => setFormData({ ...formData, commission_rate: parseFloat(e.target.value) || 0 })}
                  className="bg-white flex-1"
                />
                <span className="agent-form-suffix text-xs">%</span>
              </div>

              {/* Address */}
              <div className="flex items-start gap-2">
                <Label htmlFor="address" className="w-56 text-right text-xs whitespace-nowrap pt-2">Address :</Label>
                <Textarea
                  id="address"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="bg-white flex-1"
                  rows={3}
                />
              </div>

              {/* City */}
              <div className="flex items-center gap-2">
                <Label htmlFor="city" className="w-56 text-right text-xs whitespace-nowrap">City :</Label>
                <Select value={formData.city_id} onValueChange={(value) => setFormData({ ...formData, city_id: value })}>
                  <SelectTrigger className="bg-white flex-1">
                    <SelectValue placeholder="-City-" />
                  </SelectTrigger>
                  <SelectContent>
                    {cities.map((city) => (
                      <SelectItem key={city.id} value={city.id}>{city.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Contact Person with Contact Details */}
              <div className="flex items-start gap-2">
                <Label htmlFor="notes" className="w-56 text-right text-xs whitespace-nowrap pt-2">Contact Person with Contact Details :</Label>
                <Textarea
                  id="notes"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="bg-white flex-1"
                  rows={3}
                />
              </div>

              {/* Contact No */}
              <div className="flex items-center gap-2">
                <Label htmlFor="phone" className="w-56 text-right text-xs whitespace-nowrap">Contact No. :</Label>
                <Input
                  id="phone"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="bg-white flex-1"
                />
              </div>

              {/* Created By (admin/account only) */}
              {canReassign && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="created_by" className="w-56 text-right text-xs whitespace-nowrap">Created By :</Label>
                  <Select
                    value={formData.created_by || "none"}
                    onValueChange={(value) => setFormData({ ...formData, created_by: value === "none" ? "" : value })}
                  >
                    <SelectTrigger className="bg-white flex-1">
                      <SelectValue placeholder="-User-">
                        {formData.created_by ? (profilesMap[formData.created_by] || "Unknown User") : "-Unassigned-"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">-Unassigned-</SelectItem>
                      {profiles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.username || `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Unknown"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}


              {/* Buttons */}
              <div className="flex justify-center gap-2 pt-4">
                <Button type="submit" disabled={saving} variant="outline" className="px-6 bg-gray-100 border-gray-400 text-black hover:bg-gray-200">
                  {saving ? "Saving…" : isEditMode ? "Update" : "Add"}
                </Button>
                <Button type="button" variant="outline" onClick={handleReset} className="px-6 bg-gray-100 border-gray-400 text-black hover:bg-gray-200">
                  Reset
                </Button>
              </div>
            </form>
        </LegacyFormPanel>
      </main>
    </div>
  );
}
