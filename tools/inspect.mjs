// Text only. Extract sample pitches without decoding audio.
import L from '../src/language.js';
import { inspect } from './inspect-core.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const bank = { ...require('../assets/chamber.json'), ...require('../assets/solo.json'), ...require('../assets/orchestra.json'), ...require('../assets/bows.json') };
const roots = Object.fromEntries(Object.entries(bank).map(([name, rows]) => [name, Object.keys(rows).map(Number)]));
inspect(L, roots);
