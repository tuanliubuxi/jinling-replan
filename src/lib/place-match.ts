import type { Place } from "@/types/place";

export function namesFor(place: Place): string[] {
  return [place.name, ...(place.aliases || []), ...(place.id === "qinhuai_night" ? ["秦淮夜景", "秦淮夜色", "秦淮河夜景"] : []), ...(place.id === "citywall" ? ["明城墙", "城墙"] : []), ...(place.id === "xinjiekou" ? ["德基", "金鹰", "新百", "中央商场", "新街口铜像", "新街口孙中山像"] : [])];
}

// “南京城墙博物馆”中的“城墙”不能同时强制安排湖畔城墙。
export function mentionedNames(query: string, place: Place, catalog: Place[]): string[] {
  return namesFor(place).filter(name => {
    let index = query.indexOf(name);
    while (index >= 0) {
      const start = index;
      const shadowed = catalog.some(other => other.id !== place.id && namesFor(other).some(long => {
        if (long.length <= name.length) return false;
        let at = query.indexOf(long);
        while (at >= 0) { if (at <= start && at + long.length >= start + name.length) return true; at = query.indexOf(long, at + 1); }
        return false;
      }));
      if (!shadowed) return true;
      index = query.indexOf(name, index + name.length);
    }
    return false;
  });
}

// 否定和转折按分句处理。同个词多次出现时，最后一次明确表态优先。
export function preferenceText(text: string) {
  return text.toLowerCase()
    .replace(/不要错过|别错过|不能错过/g,"一定去")
    .replace(/不只是?|不仅(?:仅)?是?|不止是?|别只|不要只|不想只|不能只/g,"还想")
    .replace(/但是|不过|而是|改为|改成|改去|还是想|另外|顺便|也想|还想|[？?！!]/g,"，");
}

export function preference(query: string, words: string[]) {
  let result: boolean | undefined;
  for (const clause of preferenceText(query).split(/[，。；,;、\n]/)) {
    let last = -1;
    for (const word of words) {
      if (!word) continue;
      const at = clause.lastIndexOf(word);
      if (at < 0 || at < last) continue;
      last = at;
      const before = clause.slice(0,at);
      const after = clause.slice(at+word.length);
      result = !(/(?:不想|不要|不去|不逛|不喜欢|不考虑|不安排|不看|不吃|不需要|不打算|没兴趣|别去|别再|别安排|别推荐|避开|排除|删除|去掉|取消|跳过|放弃|除了)[^，。]{0,8}$|不$/.test(before)
        || /^(?:就|先|这次|已经|我)?(?:算了|不去|别去|不想去|不考虑|不逛|不要了|去过了|逛过了|没兴趣|没必要|不感兴趣)/.test(after));
    }
  }
  return result;
}

export function affirmative(query: string, phrase: string) {
  return preference(query,[phrase]) === true;
}
