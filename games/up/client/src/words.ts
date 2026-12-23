/** What everybody has to say for themselves. */
export const SAYS = {
  fell: ['I meant to do that.', 'As planned.', 'Nobody saw that.', 'It was boring up there.', 'Gravity is rude.', 'I live here now.', 'Down is the new up.', 'A tactical fall.'],
  back: ['If I fits, I sits.', 'Box!', 'My box.', 'We never left.'],
  cucumber: ['SNAKE!', 'NOPE', 'WHY IS IT GREEN', 'AAAAAA', 'not today, salad'],
  duck: ['Excuse me?!', 'It drives?!', 'Hoovered.', 'That was a DUCK'],
  water: ['Rude.', 'I am a towel now.', 'Moist.', 'I just licked this!'],
  pigeon: ['Sorry, sir.', 'He has a TIE', 'Pardon ME'],
  coo: ['I have a MEETING', 'As per my last coo', 'Let’s take this offline', 'My lawyer will hear of this', 'Coo.'],
  quack: ['QUACK', 'BEEP. QUACK.', 'Mind the duck'],
  booped: ['Hey!', 'Rude!', 'EXCUSE ME', 'I felt that', 'Unhand me'],
  boop: ['boop', 'oops', 'bap', 'hehe', 'it slipped'],
  loaf: ['The loaf is closed.', 'No.', 'I am bread.'],
  jean: ['mrrp?', 'zzz… mrrp', 'five more minutes'],
  splash: ['Of course.', 'I was promised no water.', 'WHO', 'Every. Single. Time.'],
  top: ['Oh no. My paw slipped.', 'Gravity check.', 'Watch this.'],
} as const;
export type Topic = keyof typeof SAYS;
export const sayOf = (topic: Topic, n: number): string => SAYS[topic][Math.abs(Math.floor(n)) % SAYS[topic].length];

export const ITEM_HINT = ['boop!', 'zoomies!', 'blast off!', 'hover!', 'be bread', 'climb!'] as const;
/** What a zone says as a cat first gets there. */
export const ZONE_WORDS = [
  ['The Rooftops', 'going up'],
  ['Pigeon City', 'they have meetings about you'],
  ['The Moon', 'everything is cheese and nothing is heavy'],
] as const;
