export function bookingAttribution(search:string,consent:boolean){
 if(!consent)return undefined;const q=new URLSearchParams(search),code=q.get('campaign');if(!code||!/^[a-f0-9]{32}$/.test(code))return undefined;
 const result:{consent:true;code:string;utmSource?:string;utmMedium?:string;utmCampaign?:string;utmContent?:string;utmTerm?:string}={consent:true,code};
 for(const [query,key]of [['utm_source','utmSource'],['utm_medium','utmMedium'],['utm_campaign','utmCampaign'],['utm_content','utmContent'],['utm_term','utmTerm']] as const){const value=q.get(query)?.trim();if(value&&!/[\u0000-\u001f\u007f]/.test(value))result[key]=value.slice(0,100);}
 return result;
}
