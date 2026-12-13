"use client";
import Link from "next/link";
import { useState } from "react";
import type { AuthMe, Regularization } from "@/lib/contracts";
import { Button } from "./ui/button";
import { RegularizationPanel } from "./regularization-panel";
import { TrialExpiredModal } from "./trial-expired-modal";

export function OwnerRecovery({ profile, data, error }: { profile: AuthMe; data: Regularization; error?: string }) {
  const [account, setAccount] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const expired = data.trial.expired || data.accessStatus === "TRIAL_EXPIRED";
  const offerPolicy = expired && data.trialEndAction;
  return <main className="kalend-ui k-owner-recovery" aria-label="Regularização do painel do proprietário">
    <header className="k-owner-recovery-heading">
      <div><h1>{expired ? "Seu teste gratuito terminou" : "Regularize sua assinatura"}</h1><p>{offerPolicy === "EXPIRE" ? "Consulte sua conta ou escolha um plano quando desejar." : "Escolha um plano para continuar usando o Kalend."}</p></div>
      <Button variant="secondary" onClick={() => setAccount(true)}>Minha conta</Button>
    </header>
    {error && <p role="alert">{error}</p>}
    {offerPolicy && !showCheckout ? <div className="k-actions">
      {offerPolicy === "OFFER_CHECKOUT" && data.checkoutTarget
        ? <Link className="k-button k-button-primary" href={data.checkoutTarget}>Consultar oferta de assinatura</Link>
        : <Button onClick={() => setShowCheckout(true)}>Escolher um plano</Button>}
    </div> : <RegularizationPanel companyId={profile.selectedCompanyId!} state={data} recovery compactRecovery />}
    {account && <TrialExpiredModal profile={profile} data={data} accountOnly onBack={() => setAccount(false)} />}
  </main>;
}
