/**
 * Topic groups ("mavzu") inside a unit, and the practice-session topic keys
 * for unit and group tests. Pure functions with no React or DOM imports: the
 * server's practice-start route resolves the same keys with the same rules
 * (src/server/routes/student.ts), so the two can never drift apart.
 */

/** Groups topics that don't share a prefix with any other topic in their unit. */
export const REST_GROUP_ID = "__rest";
export const REST_GROUP_NAME = "Boshqa ko‘nikmalar";

/** Session topic key for a whole-unit test: `unit_<slug of the unit name>`. */
export const UNIT_TEST_PREFIX = "unit_";
/** Session topic key for a topic-group test: `group_<slug of the group name>`. */
export const GROUP_TEST_PREFIX = "group_";

/** Questions in a unit or group test. */
export const UNIT_TEST_QUESTIONS = 15;

/**
 * Lower-case ASCII slug in the style of the bank's own topic ids
 * ("Ko’pburchaklar va to’rtburchaklar" → "ko_pburchaklar_va_to_rtburchaklar").
 * Session topic keys built from it read back sensibly through the app's
 * generic topic-id fallbacks (History, the finish RPC's topic_name).
 */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** "Tenglamalar. Kvadrat tenglamalar" → "Tenglamalar"; null when the name has no ". " prefix. */
export function topicNamePrefix(name: string): string | null {
  const index = name.indexOf(". ");
  if (index <= 0) return null;
  const prefix = name.slice(0, index).trim();
  return prefix || null;
}

export interface DerivedTopicGroup {
  /** `prefix:<slug>` for a prefix group, REST_GROUP_ID for the remainder. */
  id: string;
  name: string;
  topicIds: string[];
}

/**
 * Groups a unit's topics by the curriculum's own naming: the part of a topic
 * name before the first ". " names its group, when at least two topics in the
 * unit share it. Topics that share a prefix with no other topic go to
 * "Boshqa ko‘nikmalar". Returns null when that grouping says nothing: no
 * shared prefix at all, or a single group holding the whole unit (e.g. every
 * topic in "Modul va modulli ifodalar" starts with "Modul.").
 */
export function deriveTopicGroups(topics: readonly { id: string; name: string }[]): DerivedTopicGroup[] | null {
  const byPrefix = new Map<string, { name: string; topicIds: string[] }>();
  for (const topic of topics) {
    const prefix = topicNamePrefix(topic.name);
    if (!prefix) continue;
    const key = slugify(prefix);
    if (!key) continue;
    const group = byPrefix.get(key) ?? { name: prefix, topicIds: [] };
    group.topicIds.push(topic.id);
    byPrefix.set(key, group);
  }
  const groups: DerivedTopicGroup[] = [...byPrefix.entries()]
    .filter(([, group]) => group.topicIds.length >= 2)
    .map(([key, group]) => ({ id: `prefix:${key}`, name: group.name, topicIds: group.topicIds }));
  if (groups.length === 0) return null;
  const grouped = new Set(groups.flatMap((group) => group.topicIds));
  const rest = topics.filter((topic) => !grouped.has(topic.id)).map((topic) => topic.id);
  if (groups.length === 1 && rest.length === 0) return null;
  if (rest.length > 0) groups.push({ id: REST_GROUP_ID, name: REST_GROUP_NAME, topicIds: rest });
  return groups;
}

/** Topic name as shown inside its group card: "Tenglamalar. Kvadrat tenglamalar" → "Kvadrat tenglamalar". */
export function nameWithinGroup(topicName: string, groupName: string): string {
  const prefix = `${groupName}. `;
  return topicName.startsWith(prefix) && topicName.length > prefix.length ? topicName.slice(prefix.length) : topicName;
}

export const unitTestTopicKey = (unitName: string) => `${UNIT_TEST_PREFIX}${slugify(unitName)}`;
export const groupTestTopicKey = (groupName: string) => `${GROUP_TEST_PREFIX}${slugify(groupName)}`;

export function isUnitOrGroupTestKey(topicId: string): boolean {
  return topicId.startsWith(UNIT_TEST_PREFIX) || topicId.startsWith(GROUP_TEST_PREFIX);
}

/**
 * The topic ids a unit/group test key covers, given the subject's units and
 * topics. Empty when the key matches nothing (a renamed unit, say).
 */
export function resolveTestTopicIds(
  key: string,
  units: readonly { name: string; topicIds: readonly string[] }[],
  topics: readonly { id: string; name: string }[],
): string[] {
  if (key.startsWith(UNIT_TEST_PREFIX)) {
    const slug = key.slice(UNIT_TEST_PREFIX.length);
    if (!slug) return [];
    const unit = units.find((candidate) => slugify(candidate.name) === slug);
    return unit ? [...unit.topicIds] : [];
  }
  if (key.startsWith(GROUP_TEST_PREFIX)) {
    const slug = key.slice(GROUP_TEST_PREFIX.length);
    if (!slug) return [];
    const ids = topics
      .filter((topic) => {
        const prefix = topicNamePrefix(topic.name);
        return prefix !== null && slugify(prefix) === slug;
      })
      .map((topic) => topic.id);
    return ids.length >= 2 ? ids : [];
  }
  return [];
}

/** Best-effort label for a unit/group test key where the curriculum is not at hand ("Bo‘lim testi: Tenglamalar va tengsizliklar"). */
export function testKeyLabel(key: string): string | null {
  const [kind, slug] = key.startsWith(UNIT_TEST_PREFIX)
    ? ["Bo‘lim testi", key.slice(UNIT_TEST_PREFIX.length)]
    : key.startsWith(GROUP_TEST_PREFIX)
      ? ["Mavzu testi", key.slice(GROUP_TEST_PREFIX.length)]
      : [null, ""];
  if (!kind) return null;
  const words = slug.replace(/_+/g, " ").trim();
  return words ? `${kind}: ${words.charAt(0).toUpperCase()}${words.slice(1)}` : kind;
}
