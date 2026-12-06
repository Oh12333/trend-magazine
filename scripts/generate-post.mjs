#!/usr/bin/env node
// Section 9 공개 게시물(Markdown + JSON)을 만든다.
import { join } from 'node:path';
import { loadCatalog } from './lib/catalog.mjs';
import { pickForWeek } from './lib/pick.mjs';
import { rotationInfo, upcomingFriday } from './lib/rotation.mjs';
import { buildPost } from './lib/post.mjs';
import { addToPublished, toPublishedEntry } from './lib/publish.mjs';
import { readJson, writeJson, writeText, todayKST, parseArgs } from './lib/util.mjs';

const ROOT = process.cwd();
const args = parseArgs();

async function main() {
  const today = args.today || todayKST();
  const friday = args.date || upcomingFriday(today);
  const catalog = await loadCatalog(join(ROOT, 'data/sources.json'));
  const candidates = (await readJson(join(ROOT, 'data/candidates.json')).catch(() => ({ candidates: [] }))).candidates || [];
  const published = (await readJson(join(ROOT, 'data/published.json')).catch(() => ({ items: [] }))).items || [];
  const crossCheckFile = args.crosscheck ? String(args.crosscheck) : join(ROOT, 'data/crosscheck.json');
  const crossCheckAll = await readJson(crossCheckFile).catch(() => ({}));

  const info = rotationInfo(friday);
  const category = args.category || info.category;
  const { pick } = pickForWeek({ candidates, published, catalog, category, asOf: friday });
  if (!pick) {
    console.error(`[post] ${friday} 게시할 후보가 없습니다.`);
    process.exit(1);
  }
  const c = pick.candidate;
  const crossCheck = { ...(crossCheckAll[String(c.id)] || {}), ...(crossCheckAll[friday] || {}) };
  const post = buildPost({ candidate: c, category: pick.category, slug: friday, catalog, crossCheck, asOf: c.verifiedDate || friday });

  const mdPath = join(ROOT, 'posts', `${friday}.md`);
  const jsonPath = join(ROOT, 'posts', `${friday}.json`);
  if (!args['dry-run']) {
    await writeText(mdPath, post.markdown);
    await writeJson(jsonPath, post.json);
  }

  if (args.publish) {
    if (post.status !== 'ready') {
      console.log('※ --publish 는 크로스 체크가 끝난 ready 게시물에만 쓸 수 있습니다. published.json 은 그대로 둡니다.');
    } else if (args['dry-run']) {
      console.log('※ --dry-run 이라 published.json 은 바꾸지 않았습니다.');
    } else {
      const pubPath = join(ROOT, 'data/published.json');
      const pubStore = await readJson(pubPath).catch(() => ({ schemaVersion: 1, items: [] }));
      const entry = toPublishedEntry(c, { slug: friday, category: pick.category, publishedAt: friday, catalog });
      const { items, added, reason } = addToPublished(pubStore.items || [], entry);
      if (added) {
        await writeJson(pubPath, { ...pubStore, items, updatedAt: today });
        console.log(`published.json 에 추가했습니다: ${c.name}`);
      } else {
        console.log(`published.json 에 추가하지 않았습니다: ${reason}`);
      }
    }
  }

  console.log(post.markdown);
  console.log(`---\n상태: ${post.status === 'ready' ? '게시 가능(ready)' : '초안(draft)'} · 파일: ${mdPath}`);
  if (post.missingCrossChecks.length) {
    console.log(`남은 크로스 체크: ${post.missingCrossChecks.map((m) => m.label).join(' / ')}`);
  }
  if (post.reasonErrors.length) console.log(`선정 이유 문제: ${post.reasonErrors.join(' / ')}`);
  if (post.status !== 'ready') {
    console.log('※ data/crosscheck.json 의 해당 날짜(또는 후보 id)에 확인 항목을 true로 채우면 ready가 됩니다.');
  }
}

main().catch((err) => { console.error('[post] 실패:', err.message); process.exit(1); });
