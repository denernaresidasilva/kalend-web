export type ContentCard = { title: string; body: string };
export type SalesContent = {
  title: string; subtitle: string; description: string; seoTitle: string; seoDescription: string;
  ctaLabel: string; ctaTarget: string; image: string | null; video: string | null;
  benefits: ContentCard[]; features: ContentCard[]; testimonials: ContentCard[]; faq: ContentCard[];
  hiddenSections: string[];
};

export const salesDefaults: SalesContent = {
  title: "Organize sua rotina. Valorize cada atendimento.",
  subtitle: "Agenda e gestão para seu negócio",
  description: "Conheça os planos, recursos e limites do Kalend para empresas que trabalham com agendamento.",
  seoTitle: "Kalend | Agenda e gestão para seu negócio",
  seoDescription: "Conheça o Kalend, consulte os planos disponíveis e veja as condições para começar.",
  ctaLabel: "Conhecer os planos",
  ctaTarget: "#planos",
  image: null, video: null,
  benefits: [], features: [], testimonials: [], faq: [], hiddenSections: [],
};

export const eventLabels: Record<string, string> = {
  VISIT: "Visitas consentidas", BUY_CLICK: "Cliques em contratar",
  TRIAL_CLICK: "Cliques em teste grátis", SIGNUP_STARTED: "Cadastros iniciados",
  SIGNUP_COMPLETED: "Cadastros concluídos", COMPANY_CREATED: "Empresas criadas",
  TRIAL_ACTIVATED: "Testes ativados", CHECKOUT_STARTED: "Checkouts iniciados",
  PAYMENT_CONFIRMED: "Pagamentos confirmados", SUBSCRIPTION_ACTIVATED: "Assinaturas ativadas",
  TRIAL_CONVERTED: "Conversões de teste para pago", SIGNUP_ERROR: "Falha de cadastro",
  CHECKOUT_ERROR: "Checkout com resultado incerto", PAYMENT_FAILED: "Falha de pagamento",
  ACTIVATION_REVIEW: "Ativação requer revisão",
};
