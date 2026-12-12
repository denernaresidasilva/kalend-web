/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const React = require("react");
const loader = require("./helpers/load-ts.cjs");
test("monthly enrollment requires consent, sends the offer price and refuses lookalike checkout hosts", async () => {
  const dom = new JSDOM('<div id="root"></div>');
  global.window = dom.window;
  global.document = dom.window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = require("react-dom/client");
  const calls = [],
    destinations = [];
  const load = loader(
    {
      "@/lib/api": {
        jsonBody: (body) => ({ body }),
        tenantApi: async (company, path, init) => {
          if (path.endsWith("/offers"))
            return [
              {
                id: "abc",
                name: "Mensal",
                product: { priceCents: 8500 },
                terms: "Mensalidade",
              },
            ];
          if (!init) return [];
          calls.push([
            company,
            path,
            init.body.accepted,
            init.body.amountCents,
          ]);
          return { checkoutUrl: "https://mercadopago.com.br.example.test/pay" };
        },
      },
    },
    { window: { location: { assign: (v) => destinations.push(v) } } },
  );
  const { ClientSubscriptionsPanel } = load(
    "components/bookings/client-subscriptions-panel.tsx",
  );
  const root = createRoot(document.querySelector("#root"));
  try {
    await React.act(async () =>
      root.render(
        React.createElement(ClientSubscriptionsPanel, {
          own: true,
          companyId: "a",
          userId: "u",
        }),
      ),
    );
    const consent = document.querySelector("input[type=checkbox]");
    assert.ok(consent.required);
    const button = consent.form.querySelector("button");
    await React.act(async () => button.click());
    assert.equal(calls.length, 0);
    await React.act(async () => {
      consent.click();
      button.click();
    });
    assert.deepEqual(calls, [
      ["a", "/operations/client-subscriptions/offers/abc/checkout", true, 8500],
    ]);
    assert.deepEqual(destinations, []);
    assert.match(document.body.textContent, /Destino de pagamento inválido/);
  } finally {
    await React.act(async () => root.unmount());
    dom.window.close();
  }
});
