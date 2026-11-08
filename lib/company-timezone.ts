"use client";
import { useAuth } from '@/components/auth-provider';
/** New API sessions always return timezone. Schema default supports the older API during rolling updates. */
export function useCompanyTimezone(): string {
  const { profile } = useAuth();
  return profile?.memberships.find(m => m.company.id === profile.selectedCompanyId)?.company.timezone ?? 'America/Sao_Paulo';
}
