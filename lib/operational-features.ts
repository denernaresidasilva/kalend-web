/** Codes correspond to enforced API entitlements; display names never determine authorization. */
export const OPERATIONAL_FEATURES = [
 {code:"advanced_intake",name:"Anamnese e formulários privados"},
 {code:"booking_widget",name:"Widget de agendamento"},
 {code:"advanced_campaigns",name:"Campanhas com atribuição"},
 {code:"business_intelligence",name:"Inteligência do negócio"},
 {code:"verified_reviews",name:"Avaliações verificadas"},
 {code:"shared_resources",name:"Salas e equipamentos"},
 {code:"inventory",name:"Estoque e materiais"},
 {code:"packages",name:"Pacotes e clubes de clientes"},
 {code:"gift_cards",name:"Gift Cards"},
 {code:"ai_assistant",name:"Ferramentas do assistente IA"},
] as const;
