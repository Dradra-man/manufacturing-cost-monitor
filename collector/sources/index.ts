import type { Source } from '../types.ts';
import { bls } from './bls.ts';
import { boj } from './boj.ts';
import { eurostat } from './eurostat.ts';
import { frankfurter } from './frankfurter.ts';
import { ilo } from './ilo.ts';
import { jepx } from './jepx.ts';
import { mhlw } from './mhlw.ts';
import { nbs } from './nbs.ts';
import { oecd } from './oecd.ts';
import { worldbank } from './worldbank.ts';

export const sources: Source[] = [worldbank, boj, nbs, eurostat, bls, ilo, oecd, mhlw, jepx, frankfurter];
