/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { JSDOM } = require('jsdom');
const load = require('./helpers/load-ts.cjs')({
  'next/link': ({ href, children }) => React.createElement('a', { href }, children),
  'next/navigation': { useRouter: () => ({}) },
  'next/image': ({ src, alt }) => React.createElement('img', { src, alt }),
});
const { SalesMedia } = load('components/landing/sales-media.tsx');
const { LandingPage } = load('components/landing/landing-page.tsx');
const { salesDefaults } = load('lib/system-pages.ts');

test('published landing uses structured content as text, honours hidden sections and never injects media markup', () => {
  const content = {
    ...salesDefaults,
    title: '<img onerror="unsafe">',
    hiddenSections: ['faq', 'pricing'],
    ctaTarget: '/planos',
    testimonials: [{ title: 'Cliente', body: 'Gostei da agenda.' }],
  };
  const page = renderToStaticMarkup(React.createElement(LandingPage, { content }));
  const doc = new JSDOM(page).window.document;
  assert.equal(doc.querySelector('h1').textContent, content.title);
  assert.equal(doc.querySelector('h1 img'), null);
  assert.equal(doc.querySelector('#faq'), null);
  assert.equal(doc.querySelector('#planos'), null);
  assert.equal(doc.querySelector('.lp-hero-actions a').getAttribute('href'), '/planos');
  assert.match(doc.querySelector('blockquote').textContent, /Gostei da agenda/);
});

test('unsaved preview accepts only same-origin commercial assets and renders a configured video', () => {
  const denied = renderToStaticMarkup(React.createElement(SalesMedia, {
    content: { image: 'https://unapproved.example/photo.png', video: '/commercial/../sensitive.mp4' },
  }));
  assert.equal(denied, '');
  const allowed = renderToStaticMarkup(React.createElement(SalesMedia, {
    content: { image: '/commercial/cover.webp', video: '/commercial/intro.mp4' },
  }));
  const video = new JSDOM(allowed).window.document.querySelector('video');
  assert.equal(video.getAttribute('src'), '/commercial/intro.mp4');
  assert.equal(video.getAttribute('poster'), '/commercial/cover.webp');
  assert.equal(video.getAttribute('preload'), 'none');
});
