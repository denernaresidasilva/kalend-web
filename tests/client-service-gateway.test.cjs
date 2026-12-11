/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const { JSDOM } = require('jsdom');
const loader = require('./helpers/load-ts.cjs');

const dom = new JSDOM('<div id="root"></div>');
for (const key of ['window', 'document', 'navigator'])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: key === 'window' ? dom.window : dom.window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = require('react-dom/client');
const tick = () => new Promise((resolve) => setTimeout(resolve, 25));
const companyId = 'merchant-qa';
const userId = 'owner-qa';
const unitId = 'main';
const configured = {
  gateway: 'MERCADO_PAGO',
  environment: 'SANDBOX',
  configured: true,
  webhookSecretConfigured: true,
  status: 'PENDING_VALIDATION',
  lastValidatedAt: null,
  recurringEnabled: false,
  limitation: 'Cobrança recorrente desabilitada.',
};

test('hides settings while the deployed API does not expose the company-scoped route', async () => {
  const calls = [];
  const load = loader({
    '@/lib/api': {
      tenantApi: async (...args) => {
        calls.push(args);
        throw Object.assign(new Error('Not found'), { status: 404 });
      },
    },
  });
  const { ClientServiceGatewaySettings } = load(
    'components/bookings/client-service-gateway-settings.tsx',
  );
  const root = createRoot(document.getElementById('root'));
  try {
    await React.act(async () => {
      root.render(
        React.createElement(ClientServiceGatewaySettings, {
          companyId,
          userId,
          unitId,
        }),
      );
      await tick();
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], companyId);
    assert.equal(calls[0][3], userId);
    assert.equal(calls[0][4], unitId);
    assert.doesNotMatch(document.body.textContent, /Gateway das mensalidades/);
  } finally {
    await React.act(async () => root.unmount());
    dom.window.close();
  }
});

test('does not expose credential entry when company settings access is denied', async () => {
  const load = loader(
    {
      '@/lib/api': {
        tenantApi: async () => {
          throw Object.assign(new Error('Acesso não autorizado.'), {
            status: 403,
          });
        },
      },
    },
    { Error },
  );
  const { ClientServiceGatewaySettings } = load(
    'components/bookings/client-service-gateway-settings.tsx',
  );
  const root = createRoot(document.getElementById('root'));
  try {
    await React.act(async () => {
      root.render(
        React.createElement(ClientServiceGatewaySettings, {
          companyId,
          userId,
          unitId,
        }),
      );
      await tick();
    });
    assert.match(document.body.textContent, /Acesso não autorizado/);
    assert.equal(document.querySelector('form'), null);
  } finally {
    await React.act(async () => root.unmount());
  }
});

test('saves tenant credentials without rendering them and exposes validation with no charge', async () => {
  const calls = [];
  let connected = false;
  const load = loader(
    {
      '@/lib/api': {
        tenantApi: async (company, path, init, user, unit) => {
          calls.push({ company, path, init, user, unit });
          if (!init) return configured;
          if (path.endsWith('/test')) {
            connected = true;
            return {
              credentials: 'VALIDATED_READ_ONLY',
              webhook: 'CONFIGURED_UNVERIFIED',
              integrationStatus: 'PENDING_VALIDATION',
              externalChargeCreated: false,
            };
          }
          return configured;
        },
        jsonBody: (body) => ({ body: JSON.stringify(body) }),
      },
    },
    { FormData: dom.window.FormData },
  );
  const { ClientServiceGatewaySettings } = load(
    'components/bookings/client-service-gateway-settings.tsx',
  );
  const root = createRoot(document.getElementById('root'));
  try {
    await React.act(async () => {
      root.render(
        React.createElement(ClientServiceGatewaySettings, {
          companyId,
          userId,
          unitId,
        }),
      );
      await tick();
    });
    const inputs = [...document.querySelectorAll('input[type=password]')];
    assert.equal(inputs.length, 2);
    const setValue = (input, value) => {
      const setter = Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype,
        'value',
      ).set;
      setter.call(input, value);
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    };
    await React.act(async () => {
      setValue(inputs[0], 'token-ficticio-merchant-qa');
      setValue(inputs[1], 'webhook-ficticio-qa');
      await tick();
    });
    await React.act(async () => {
      inputs[0].closest('form').dispatchEvent(
        new dom.window.Event('submit', { bubbles: true, cancelable: true }),
      );
      await tick();
      await tick();
    });
    const save = calls.find((call) => call.init?.method === 'POST');
    assert.equal(save.company, companyId);
    assert.equal(save.user, userId);
    assert.equal(save.unit, unitId);
    assert.deepEqual(JSON.parse(save.init.body), {
      environment: 'SANDBOX',
      credentials: 'token-ficticio-merchant-qa',
      webhookSecret: 'webhook-ficticio-qa',
    });
    assert.equal(inputs[0].value, '');
    assert.equal(inputs[1].value, '');
    assert.doesNotMatch(document.body.textContent, /token-ficticio|webhook-ficticio/);
    assert.match(document.body.textContent, /Recorrência continua desabilitada/);

    const validate = [...document.querySelectorAll('button')].find((button) =>
      button.textContent.includes('Validar credencial sem cobrança'),
    );
    await React.act(async () => {
      validate.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
      await tick();
      await tick();
    });
    assert.equal(connected, true);
    assert.match(document.body.textContent, /Webhook segue sem validação/);
    assert.ok(calls.some((call) => call.path.endsWith('/gateway/test')));
  } finally {
    await React.act(async () => root.unmount());
    dom.window.close();
  }
});
