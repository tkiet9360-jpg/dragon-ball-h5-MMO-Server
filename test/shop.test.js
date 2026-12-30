const test = require('node:test');
const assert = require('node:assert/strict');

const items = require('../source/Model/base/item.js');
const catalog = require('../source/game/shop/catlog.js');
const prices = require('../source/game/shop/data_shop.js');

const itemById = new Map(items.map(item => [Number(item.id), item]));
const priceById = new Map(prices.map(price => [Number(price.idvp), price]));

test('every catalog item exists in the item database and has a price', () => {
  for (const shop of catalog) {
    for (const category of shop.data || []) {
      for (const id of category.list || []) {
        assert.ok(itemById.has(Number(id)), `Missing item definition: ${id} in shop ${shop.id}`);
        assert.ok(priceById.has(Number(id)), `Missing price definition: ${id} in shop ${shop.id}`);
      }
    }
  }
});

test('Uron sells all six upgrade materials for zeni and does not buy them back', () => {
  const uron = catalog.find(shop => shop.id === 'a3' && shop.npc === 'a2a');
  assert.ok(uron, 'Uron shop catalog is missing');

  const upgradeCategory = uron.data.find(category => category.name === 'Vật phẩm nâng cấp');
  assert.ok(upgradeCategory, 'Upgrade-material category is missing');
  assert.deepEqual(upgradeCategory.list.map(Number), [161, 162, 163, 164, 165, 166]);

  for (const id of upgradeCategory.list) {
    const item = itemById.get(Number(id));
    const price = priceById.get(Number(id));
    assert.ok(item, `Missing item ${id}`);
    assert.equal(item.type, 'item', `Item ${id} must be an inventory material`);
    assert.equal(price.type, 'zeni', `Item ${id} must use zeni`);
    assert.ok(price.buy > 0, `Item ${id} must have a positive purchase price`);
    assert.equal(price.sell, -1, `Item ${id} must not be sellable back`);
  }
});
