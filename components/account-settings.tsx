"use client";
import { AssistantSettings } from "./assistant-settings";
import { ConfirmationsPanel } from "./bookings/confirmations-panel";
import { WaitlistPanel } from "./bookings/waitlist-panel";
import { DepositPolicies } from "./bookings/deposit-policies";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./auth-provider";
import { EvolutionSettings } from "./evolution-settings";
import { EmailSettings } from "./email-settings";
import { PushSettings } from "./push-settings";
import { NotificationCenter } from "./notification-center";
import { AccountSecurity } from "./account-security";
import { PaletteControl } from "./theme/palette-control";
import { ThemeControl } from "./theme/theme-control";
import { CommunicationOperations } from "./communication-operations";
import { tenantApi } from "@/lib/api";
import { logoutAllSessions } from "@/lib/account-session";
import { settingsSections, type SettingsSection } from "@/lib/settings";
export function AccountSettings({ section }: { section?: SettingsSection }) {
  const { profile, loading, logout } = useAuth();
  const router = useRouter();
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [aiAccess, setAiAccess] = useState("");
  const accountCompanyId = profile?.selectedCompanyId;
  const accountUnitId = profile?.selectedUnitId ?? null;
  const accountUserId = profile?.user.id ?? "";
  const accountRole = profile?.memberships.find(item => item.company.id === accountCompanyId)?.role;
  const key = `${accountCompanyId}:${accountUnitId}:${accountUserId}`;
  useEffect(() => {
    if (section || !accountCompanyId || !["OWNER", "ADMIN"].includes(accountRole ?? "")) return;
    const controller = new AbortController();
    void tenantApi<{ entitled: boolean }>(accountCompanyId, "/assistant/settings",
      { signal: controller.signal }, accountUserId, accountUnitId)
      .then(response => { if (!controller.signal.aborted) setAiAccess(response.entitled ? key : ""); })
      .catch(() => { if (!controller.signal.aborted) setAiAccess(""); });
    return () => controller.abort();
  }, [accountCompanyId, accountUnitId, accountUserId, accountRole, key, section]);
  async function leave(all: boolean) {
    if (flight.current || all && !window.confirm("Sair de todos os dispositivos?")) return;
    flight.current = true; setBusy(true); setError("");
    try { if (all) await logoutAllSessions(); await logout(); router.replace("/"); }
    catch (err) { setError(err instanceof Error ? err.message : "Não foi possível encerrar a sessão."); }
    finally { flight.current = false; setBusy(false); }
  }
  if (loading) return <main role="status">Verificando sessão…</main>;
  if (!profile) return <main><Link href="/">Entre para configurar sua conta</Link></main>;
  if (profile.systemRole === "SUPER_ADMIN" && ["agenda","inteligencia-artificial"].includes(section??"")) return <main><Link href="/super-admin/ia">Gerenciar Secretária IA</Link></main>;
  if (profile.systemRole === "SUPER_ADMIN") return <main><Link href={`/super-admin/configuracoes${section ? `/${section}` : ""}`}>Gerenciar configuração global</Link></main>;
  const membership = profile.memberships.find(m => m.company.id === profile.selectedCompanyId);
  const canConfigure = membership && ["OWNER", "ADMIN"].includes(membership.role);
  const root = "/conta/configuracoes";
  return <CommunicationOperations><main className="kalend-ui k-plans-container communication-page"><Link href={section ? root : "/conta"}>← {section ? "Configurações" : "Minha conta"}</Link><h1>{section ? settingsSections[section] : "Configurações"}</h1>{!section&&membership&&["OWNER","ADMIN","PROFESSIONAL","CLIENT"].includes(membership.role)&&<Link href="/conta/anamnese">Anamnese e formulários privados</Link>}{!section&&<><Link href="/conta/privacidade/avaliacoes">Autorizações de publicação</Link><Link href="/conta/privacidade/formularios">Meus documentos privados</Link></>}{!section&&membership&&["OWNER","ADMIN","CLIENT"].includes(membership.role)&&<Link href="/conta/avaliacoes">Avaliações verificadas</Link>}{!section&&membership&&["OWNER","ADMIN","RECEPTIONIST"].includes(membership.role)&&<Link href="/conta/clientes">Clientes</Link>}{!section&&membership&&["OWNER","ADMIN","ACCOUNTANT"].includes(membership.role)&&<><Link href="/conta/campanhas">Campanhas e atribuição</Link><Link href="/conta/inteligencia">Inteligência do negócio</Link></>}{!section&&canConfigure&&<><Link href="/conta/configuracoes/widget">Widget de agendamento</Link><Link href="/conta/configuracoes/recursos">Salas e equipamentos</Link></>}{!section && membership?.role==="OWNER" && <><Link href="/conta/configuracoes/equipe">Gerenciar permissões da equipe</Link><Link href="/conta/configuracoes/unidades">Preparar unidades</Link></>}
    {!section && <div className="k-settings-grid">{(["agenda", "inteligencia-artificial", "whatsapp", "email", "push", "notificacoes", "aparencia", "seguranca"] as const).filter(item => item === "inteligencia-artificial" ? aiAccess === key : canConfigure || !["whatsapp", "email", "agenda"].includes(item)).map(key => <section className="commercial-panel" key={key}><h2>{settingsSections[key]}</h2><Link href={`${root}/${key}`}>Gerenciar configuração</Link></section>)}</div>}
    {(section === "whatsapp" || section === "email") && (canConfigure ? <section key={profile.selectedCompanyId}><p>Configuração da empresa: {membership.company.name}</p>{section === "whatsapp" ? <EvolutionSettings scope="COMPANY" initiallyOpen /> : <EmailSettings scope="COMPANY" />}</section> : <p>Acesso não autorizado. Selecione uma empresa em que você seja proprietário ou administrador.</p>)}
    {section === "inteligencia-artificial" && (canConfigure ? <AssistantSettings key={profile.user.id+":"+profile.selectedCompanyId+":"+(profile.selectedUnitId??"main")} companyId={membership.company.id} userId={profile.user.id} unitId={profile.selectedUnitId??null} owner={membership.role === "OWNER"}/> : <p>Acesso não autorizado.</p>)}
    {section === "agenda" && (canConfigure ? <section className="k-ops-page" key={profile.selectedCompanyId}><ConfirmationsPanel companyId={membership.company.id} userId={profile.user.id} manager/><WaitlistPanel companyId={membership.company.id} userId={profile.user.id} manager/><DepositPolicies companyId={membership.company.id} userId={profile.user.id}/></section> : <p>Acesso não autorizado.</p>)}
    {section === "push" && <PushSettings />}
    {section === "notificacoes" && <NotificationCenter profile={profile} separatePush />}
    {section === "aparencia" && <><ThemeControl /><PaletteControl /></>}
    {section === "seguranca" && <AccountSecurity profile={profile} leaving={busy} onLogout={() => void leave(false)} onLogoutAll={() => void leave(true)} />}
    {error && <p role="alert">{error}</p>}
  </main></CommunicationOperations>;
}
