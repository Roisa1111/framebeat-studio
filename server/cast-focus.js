const human = /女孩|少女|姑娘|女生|男孩|少年|男生|母亲|妈妈|父亲|爸爸|奶奶|爷爷|外婆|外公|姐姐|妹妹|哥哥|弟弟/u;
const unseen = /只拍(?:道具|物件|风景)|只用(?:道具|物件|风景)|不出现人物|不要人物|无人出镜|不露面|不出镜|不入镜|不用具象人物/u;
const explicitOnlyOne = /只(?:有|画|拍|出现)(?:她|他|一个人)|只有.{0,5}(?:女孩|男孩)出镜/u;

export function castFocus(lyrics, userBrief = '', track = '') {
  if (unseen.test(userBrief)) return null;
  for (const source of [userBrief, ...lyrics.map(([, , lyric]) => lyric), track]) {
    const noun = source.match(human)?.[0];
    if (noun) return {label: noun, onlyOne: explicitOnlyOne.test(userBrief)};
  }
  return null;
}

export const featuredActor = story => story?.cast.find(actor => actor.role === 'featured');

export function featuredShots(moments, story) {
  if (story) {
    const ids = new Set(story.cast.map(actor => actor.id));
    if (moments.some(moment => moment.visual?.onScreen?.some(id => !ids.has(id)))) return false;
  }
  const actor = featuredActor(story);
  if (!actor) return true;
  const count = moments.filter(moment => moment.visual?.onScreen?.includes(actor.id)).length;
  return count >= Math.min(2, moments.length);
}
