#!/usr/bin/env node
// 그 주 금요일에 게시할 '빛나는 이웃' 한 곳을 고른다.
import { join } from 'node:path';
import { loadCatalog } from './lib/catalog.mjs';
import { pickForWeek } from './lib/pick.mjs';
import { rotationInfo, upcomingFriday } from './lib/rotation.mjs';
import { readJson, writeJson, todayKST, parseArgs } from './lib/util.mjs';

const ROOT = process.cwd();
const args = parseArgs();

async function main() {
  const today = args.today || todayKST();
  const friday = args.date || upcomingFriday(today);
  const catalog = await loadCatalog(join(ROOT, 'data/sources.json'));
  const candidates = (await readJson(join(ROOT, 'data/candidates.json')).catch(() => ({ candidates: [] }))).candidates || [];
  const published = (await readJson(join(ROOT, 'data/published.json')).catch(() => ({ items: [] }))).items || [];

  const info = rotationInfo(friday);
  const category = args.category || info.category;
  const { pick, alternates, tried } = pickForWeek({ candidates, published, catalog, category, asOf: friday });

  const out = {
    generatedAt: new Date().toISOString(),
    friday,
    requestedCategory: category,
    rotation: info,
    tried,
    pick: pick ? serialize(pick) : null,
    alternates: alternates.map(serialize),
  };
  if (!args['dry-run']) await writeJson(join(ROOT, 'data/pick.json'), out);

  console.log(`# ${friday} (${info.monday} 주) · 순서 분야: ${info.category}${category !== info.category ? ` · 지정 분야: ${category}` : ''}`);
  console.log(`시도: ${tried.map((t) => `${t.category}(후보 ${t.eligible}/${t.pool})`).join(' → ')}`);
  if (!pick) {
    console.log('\n후보가 없습니다. collect/import로 후보를 채우거나, 다음 분야로 넘어가지 못한 상태입니다.');
    process.exitCode = 1;
    return;
  }
  const c = pick.candidate;
  console.log(`\n선정: **${c.name}** (${pick.category}) · 총점 ${pick.scoreReturn.total} (인증 ${pick.scoreReturn.certScore} + 최신성 ${pick.scoreReturn.recencyScore})`);
  console.log(`주 근거: ${catalog.sourceFor(pick.scoreReturn.primary?.sourceId)?.name || '-'}`);
  if (alternates.length) console.log(`다음 후보: ${alternates.map((a) => `${a.candidate.name}(${a.scoreReturn.total})`).join(', ')}`);
  if (pick.category !== category) console.log(`\n※ ${category} 분야에 후보가 없어 ${pick.category} 분야로 넘어갔습니다.`);
}

function serialize(judged) {
  return {
    id: judged.candidate.id,
    name: judged.candidate.name,
    category: judged.category,
    verdict: judged.verdict,
    total: judged.scoreReturn.total,
    certScore: judged.scoreReturn.certScore,
    recencyScore: judged.scoreReturn.recencyScore,
    primarySourceId: judged.scoreReturn.primary?.sourceId || null,
  };
}

main().catch((err) => { console.error('[pick] 실패:', err.message); process.exit(1); });
