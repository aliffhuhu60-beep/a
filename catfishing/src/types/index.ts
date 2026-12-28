export type CatId = 'oyen' | 'hitam' | 'puteh';
export type Gender = 'male' | 'female' | 'unspecified';
export type SpeciesId = 'koi' | 'goldfish' | 'silver' | 'shubunkin';
export type GameMode = 'individual' | 'groups';
export type Quality = 'low' | 'medium' | 'high';
export type Pace = 'cinematic' | 'brisk';

export interface Participant {
  /** Stable for the life of the record. Fish, picks and groups all refer to this, never to the name. */
  id: string;
  name: string;
  gender: Gender;
}

export type ClipName =
  | 'idle' | 'sit' | 'walk' | 'run' | 'stalk' | 'crouch' | 'jump' | 'pounce' | 'swat' | 'catch'
  | 'hold' | 'miss' | 'fall' | 'swim' | 'climb' | 'shake' | 'victory' | 'play';
