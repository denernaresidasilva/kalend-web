"use client";
import {useSearchParams} from "next/navigation";
export function CampaignAttributionConsent(){
 const query=useSearchParams(),code=query.get("campaign");
 if(!code||!/^[a-f0-9]{32}$/.test(code))return null;
 return <label style={{display:"flex",gap:8,alignItems:"flex-start"}}><input key={code} type="checkbox" name="attributionConsent" style={{width:20,minWidth:20}}/>Permitir que o estabelecimento meça a origem deste agendamento para avaliar esta campanha (opcional).</label>;
}
