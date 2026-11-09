"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError, endSession } from "@/lib/api";
import {watchEditedFields} from "@/lib/pwa-update";
import type { AuthMe } from "@/lib/contracts";
function authority(profile:AuthMe){return JSON.stringify({systemRole:profile.systemRole,superAdmin:profile.user.isSuperAdmin,memberships:profile.memberships.map(m=>({id:m.id,role:m.role,restrictions:[...(m.restrictedCapabilities??[])].sort(),companyId:m.company.id,status:m.company.status,active:m.company.isActive})).sort((a,b)=>a.id.localeCompare(b.id))});}
const AuthContext = createContext<{
  profile: AuthMe | null; loading: boolean; error: string;
  reload: (showLoading?: boolean, discardUnitEdits?:boolean) => Promise<AuthMe | null>; logout: () => Promise<void>;
} | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<AuthMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const version = useRef(0),shown=useRef<AuthMe|null>(null),fields=useRef<ReturnType<typeof watchEditedFields>|null>(null),confirmed=useRef<{userId:string;companyId:string;unitId:string|null}|null>(null);
  const [unitConflict,setUnitConflict]=useState(false);
  const reload = useCallback(async (showLoading = true, discardUnitEdits=false) => {
    const current = ++version.current;
    if (showLoading) setLoading(true);
    setError("");
    try {
      const me = await api<AuthMe>("/auth/me");
      if (current === version.current) {
        const previous=shown.current,local=confirmed.current;
        const localSelection=!!local&&local.userId===me.user.id&&local.companyId===me.selectedCompanyId&&local.unitId===(me.selectedUnitId??null);
        if(previous&&previous.user.id===me.user.id&&previous.selectedCompanyId===me.selectedCompanyId&&(previous.selectedUnitId??null)!==(me.selectedUnitId??null)&&authority(previous)===authority(me)&&fields.current?.hasEdits()&&!discardUnitEdits&&!localSelection){
          setUnitConflict(true);return null;
        }
        shown.current=me;confirmed.current=null;setUnitConflict(false);setProfile(me);
      }
      return current === version.current ? me : null;
    } catch (err) {
      if (current === version.current) {
        shown.current=null;confirmed.current=null;setUnitConflict(false);setProfile(null);
        if (!(err instanceof ApiError && err.status === 401)) setError(err instanceof Error ? err.message : "Falha ao verificar sessão.");
      }
      return null;
    } finally { if (current === version.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const clear = () => { version.current++; shown.current=null;confirmed.current=null;setUnitConflict(false);setProfile(null); setLoading(false); };
    const check = () => { void reload(false); };
    fields.current=watchEditedFields(document);
    const selected=(event:Event)=>{const value=(event as CustomEvent).detail;if(value&&typeof value.userId==='string'&&typeof value.companyId==='string'&&(value.unitId===null||typeof value.unitId==='string'))confirmed.current=value;};
    window.addEventListener("kalend:unit-selection-confirmed",selected);
    window.addEventListener("kalend:session-ended", clear);
    window.addEventListener("kalend:signed-in", check);
    window.addEventListener("focus", check);
    window.addEventListener("kalend:tenant-changed", check);
    window.addEventListener("kalend:unit-changed", check);
    const timer = setTimeout(() => void reload(), 0);
    return () => { fields.current?.dispose();window.removeEventListener("kalend:unit-selection-confirmed",selected);clearTimeout(timer); window.removeEventListener("kalend:session-ended", clear); window.removeEventListener("kalend:signed-in", check); window.removeEventListener("focus", check); window.removeEventListener("kalend:tenant-changed", check);window.removeEventListener("kalend:unit-changed",check); };
  }, [reload]);
  const logout = useCallback(async () => {
    await api<void>("/auth/logout", { method: "POST" });
    endSession();
  }, []);
  return <AuthContext.Provider value={{ profile, loading, error, reload, logout }}>{unitConflict&&<section className="k-card" role="alert" aria-label="Mudança de unidade em outra aba"><p>A unidade mudou em outra aba. A edição desta página foi preservada e não será enviada para a nova unidade.</p><button type="button" onClick={()=>{if(window.confirm("Descartar a edição desta página e carregar a unidade atual da sessão?"))void reload(false,true);}}>Descartar edição e carregar unidade atual</button></section>}{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("AuthProvider required");
  return context;
}
