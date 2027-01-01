import test from 'node:test';
import assert from 'node:assert/strict';
import { foodIcon, iconId } from '../js/icons.js';

test('이름에 맞는 그림을 고른다', () => {
  for (const [name, id] of [['쌀죽', 'rice'], ['잡곡', 'grain'], ['아보카도', 'avocado'], ['다진 소고기', 'beef'], ['무', 'radish'], ['적양배추', 'redcabbage'], ['양배추', 'cabbage'], ['단호박', 'pumpkin'], ['애호박', 'zucchini'], ['새송이버섯', 'mushroom'], ['완두콩', 'peas'], ['콩나물', 'sprout']]) assert.equal(iconId(name), id, name);
  assert.equal(iconId('처음보는채소', 'veg'), 'veg');
  assert.equal(foodIcon('기저귀'), '');
});
