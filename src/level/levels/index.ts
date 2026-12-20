import type { LevelData } from '../types';
import { chapter1Defs } from './chapter1';
import { chapter2Defs } from './chapter2';
import { chapter3Defs } from './chapter3';
import type { LevelDef } from './course';

export const campaignDefs: LevelDef[] = [...chapter1Defs, ...chapter2Defs, ...chapter3Defs];
export const campaign: LevelData[] = campaignDefs.map((d) => d.data);
export const levelById = (id: number): LevelData | undefined => campaign.find((l) => l.id === id);
