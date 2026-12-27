/** Avatars are drawn as SVG on the client from a shape and a colour. */
export const AVATAR_SHAPES = [
  'orbit', 'prism', 'spark', 'wave', 'bolt', 'seed',
  'comet', 'knot', 'peak', 'ring', 'leaf', 'dice',
] as const;

export const AVATAR_COLORS = [
  '#ff5a36', '#ffc53d', '#3ddc97', '#5ac8fa', '#b497ff', '#ff7ab6', '#d7f75b', '#e9e5dc',
] as const;

export type AvatarShape = (typeof AVATAR_SHAPES)[number];

export interface Avatar {
  shape: AvatarShape;
  color: string;
}

const ADJECTIVES = [
  'Quiet', 'Rapid', 'Lucky', 'Clever', 'Odd', 'Brave', 'Mellow', 'Sharp', 'Sly', 'Vivid',
  'Nimble', 'Curious', 'Gentle', 'Wild', 'Cosmic', 'Witty', 'Bold', 'Calm', 'Jolly', 'Keen',
];

const ANIMALS = [
  'Otter', 'Ibis', 'Lynx', 'Gecko', 'Tapir', 'Heron', 'Marmot', 'Falcon', 'Panda', 'Koi',
  'Badger', 'Lemur', 'Wombat', 'Mantis', 'Puffin', 'Jackal', 'Newt', 'Bison', 'Myna', 'Okapi',
];

export function randomName(rng: () => number = Math.random): string {
  const pick = (list: string[]) => list[Math.floor(rng() * list.length)] as string;
  return `${pick(ADJECTIVES)} ${pick(ANIMALS)}`;
}

export function randomAvatar(rng: () => number = Math.random): Avatar {
  return {
    shape: AVATAR_SHAPES[Math.floor(rng() * AVATAR_SHAPES.length)] as AvatarShape,
    color: AVATAR_COLORS[Math.floor(rng() * AVATAR_COLORS.length)] as string,
  };
}
