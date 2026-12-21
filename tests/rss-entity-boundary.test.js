const test = require('node:test');
const assert = require('node:assert/strict');
const createNews = require('../src/features/noticias');

test('leitura de RSS não resolve entidades externas nem expande DTD', () => {
  const news = createNews({});
  const feed = '<!DOCTYPE rss [<!ENTITY ext SYSTEM "http://127.0.0.1:9/fixture">]>' +
    '<rss><channel><item><title>&ext; &#x110000; &#65;</title></item></channel></rss>';
  const entries = news.newsFeedEntries(feed);
  assert.equal(entries.length, 1);
  const title = news.newsXmlTag(entries[0], ['title']);
  assert.ok(title.includes('&ext;'));
  assert.ok(title.includes('A'));
  assert.equal(news.newsFeedEntries('<item>x</item>'.repeat(50), 3).length, 3);
});