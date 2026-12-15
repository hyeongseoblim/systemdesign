// 핵심 학습 규칙·콘텐츠 연결 회귀 검증. 외부 API·DB 없이 실행한다.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const web = path.join(root, 'apps/web');
const output = mkdtempSync(path.join(tmpdir(), 'jobstudy-study-test-'));
execFileSync(process.execPath, [path.join(web, 'node_modules/typescript/bin/tsc'),
  path.join(web, 'lib/study.ts'), path.join(web, 'lib/reading.ts'), path.join(web, 'lib/starterPath.ts'), path.join(web, 'lib/home.ts'), path.join(web, 'lib/deck.ts'), path.join(web, 'lib/quiz.ts'),
  path.join(web, 'lib/tracks.ts'), path.join(web, 'lib/dailyRoutine.ts'), path.join(web, 'lib/diagnostic.ts'), path.join(web, 'lib/quickBite.ts'), path.join(web, 'lib/backup.ts'),
  '--outDir', output,
  '--module', 'commonjs', '--target', 'ES2022', '--skipLibCheck', '--types', 'node',
  '--typeRoots', path.join(web, 'node_modules/@types')]);
const { matchesSearch, matchesStudy, needsReview, readStudy, readDeckSummary, writeStorage, shuffleRank, parseChecklist } = require(path.join(output, 'study.js'));
const { headings, sectionId, parseReadingPosition, readingOffset } = require(path.join(output, 'reading.js'));
const { nextStarter, STARTER_LESSONS } = require(path.join(output, 'starterPath.js'));
const { homeLearning, randomRecommendation } = require(path.join(output, 'home.js'));
const { buildCardDeck, buildStarterDeck, parseDeckProgress, resolveInitialStepIndex, deckProgressKey } = require(path.join(output, 'deck.js'));
const { computeQuizStats, parseQuizRecords, parseQuizStreak, selectQuizSession, splitBlankPrompt } = require(path.join(output, 'quiz.js'));
const { STUDY_TRACKS, getTrackById, computeTrackProgress, relatedCardsFor, recommendTrackForWeakAreas } = require(path.join(output, 'tracks.js'));
const { localDateKey, recordStudyActivity, computeDailyStreak, buildDailyRoutine } = require(path.join(output, 'dailyRoutine.js'));
const { DIAGNOSTIC_AREA_ORDER, selectDiagnosticQuestions, evaluateDiagnostic, parseDiagnosticResult } = require(path.join(output, 'diagnostic.js'));
const { extractQuickBite } = require(path.join(output, 'quickBite.js'));
const { STUDY_BACKUP_VERSION, exportStudyBackup, parseStudyBackup, importStudyBackup } = require(path.join(output, 'backup.js'));
after(() => rmSync(output, { recursive: true, force: true }));

test('검색은 제목·태그·요약, 대소문자와 공백 분리 검색어를 지원한다', () => {
  const card = { title: 'Kafka 소비자', summary: '중복 이벤트와 복구', tags: ['Outbox'] };
  assert.equal(matchesSearch(card, ' KAFKA   outbox '), true);
  assert.equal(matchesSearch(card, '복구 이벤트'), true);
  assert.equal(matchesSearch(card, 'Postgres'), false);
  assert.equal(matchesSearch(card, '   '), true);
});
test('완료 여부와 이해도는 독립적이고 힌트 필요도 복습에 포함한다', () => {
  const record = { read: '2026-09-08', done: '2026-09-08', mastery: 'hint' };
  assert.equal(matchesStudy(record, 'complete'), true);
  assert.equal(matchesStudy(record, 'review'), true);
  assert.equal(matchesStudy(record, 'reading'), false);
  assert.equal(matchesStudy(record, 'new'), false);
  assert.equal(needsReview({ ...record, mastery: 'confident' }), false);
  assert.equal(matchesStudy({}, 'new'), true);
  assert.equal(matchesStudy({ read: 'today' }, 'reading'), true);
});
test('기존 읽음·완료 키를 유지하고 손상된 이해도 값은 무시한다', () => {
  const values = new Map([['jobStudy::read::id', 'read-date'], ['jobStudy::done::id', 'done-date'], ['jobStudy::mastery::id', 'unknown']]);
  global.localStorage = { getItem: (key) => values.get(key) ?? null };
  assert.deepEqual(readStudy('id'), { read: 'read-date', done: 'done-date', mastery: undefined });
});
test('저장소 접근이 차단돼도 예외 대신 저장 실패를 반환한다', () => {
  global.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(readStudy('id'), { read: undefined, done: undefined, mastery: undefined });
  assert.equal(writeStorage('id', 'value'), false);
});
test('랜덤 정렬 키는 동일한 시드에서 복귀·재조회 후에도 유지된다', () => {
  const ids = ['card-a', 'card-b', 'card-c', 'card-d'];
  const sort = (values) => [...values].sort((a,b) => shuffleRank(a, 42) - shuffleRank(b, 42));
  assert.deepEqual(sort(ids), sort([...ids].reverse()));
  assert.notEqual(shuffleRank('card-a', 42), shuffleRank('card-a', 43));
});
test('시작 경로는 미완료 카드 순서로 안내하고 기존 완료 기록을 건너뛴다', () => {
  const cards = STARTER_LESSONS.map((lesson, index) => ({ id: `card-${index}`, slug: lesson.slug }));
  assert.equal(nextStarter(cards, {}).card.id, 'card-0');
  assert.equal(nextStarter(cards, { 'card-0': { done: 'today' } }).card.id, 'card-1');
  assert.equal(nextStarter(cards, Object.fromEntries(cards.map((card) => [card.id, { done: 'today' }]))), undefined);
  assert.equal(STARTER_LESSONS.length, new Set(STARTER_LESSONS.map((lesson) => lesson.slug)).size);
  for (const lesson of STARTER_LESSONS) {
    assert.ok(readFileSync(path.join(root, `apps/api/src/main/resources/content/${lesson.slug}.md`), 'utf8').includes(`slug: ${lesson.slug}`));
    assert.ok(lesson.takeaway && lesson.explanation && lesson.example && lesson.question && lesson.answer && lesson.answerExplanation);
  }
});
test('목차는 코드 펜스 안의 제목과 중복 질문 섹션을 제외한다', () => {
  assert.deepEqual(headings('## 1. **핵심**\n```md\n## 예시\n```\n## 이해도 확인\n'), [{ title: '1. 핵심', id: sectionId('1. 핵심') }]);
});
test('홈은 첫 방문·학습 중·초기 학습 완료에 따라 다음 행동을 바꾼다', () => {
  const starters = STARTER_LESSONS.map((lesson, i) => ({ id: `start-${i}`, slug: lesson.slug, area: 'BACKEND_DEV' }));
  const regular = [
    { id: 'database', slug: 'database-02', area: 'DATABASE' },
    { id: 'infra', slug: 'infra-01', area: 'INFRA' },
    { id: 'database-next', slug: 'database-03', area: 'DATABASE' },
    { id: 'cs', slug: 'cs-01', area: 'CS' },
  ];
  const cards = [...starters, ...regular];
  assert.equal(homeLearning(cards, {}).action, 'starter');
  assert.equal(homeLearning(cards, {}).primary.id, 'start-0');
  const completed = Object.fromEntries(starters.map(card => [card.id, { done: '2026-10-07' }]));
  const finished = homeLearning(cards, completed);
  assert.equal(finished.starterComplete, true);
  assert.equal(finished.action, 'explore');
  assert.equal(finished.primary.id, 'database');
  assert.equal(finished.starter, undefined);
  const continuing = homeLearning(cards, { ...completed, database: { read: '2026-10-06' }, infra: { read: '2026-10-07' } });
  assert.equal(continuing.action, 'continue');
  assert.equal(continuing.primary.id, 'infra');
  const reviewing = homeLearning(cards, { ...completed, infra: { done: 'today', mastery: 'hint' } });
  assert.equal(reviewing.action, 'review');
  assert.equal(reviewing.primary.id, 'infra');
  assert.equal(reviewing.review.length, 1);
  assert.equal(homeLearning(cards, { database: { done: 'today' } }).action, 'explore', '일반 학습을 시작했다면 초기 학습으로 강제 복귀하지 않는다');
  assert.equal(homeLearning(cards.slice(1), completed).starterComplete, false, '누락된 목록을 완료로 오인하지 않는다');
  assert.equal(new Set(finished.recommendations.map(card => card.area)).size, finished.recommendations.length);
  assert.ok(finished.recommendations.every(card => card.id !== finished.primary.id));
  const allDone = Object.fromEntries(cards.map(card => [card.id, { done: 'today' }]));
  assert.equal(homeLearning(cards, allDone).primary, undefined);
  assert.equal(homeLearning(cards, allDone).completeCount, cards.length);
});
test('랜덤 추천은 미학습을 우선하고 재추천·모두 완료·빈 목록을 처리한다', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const records = { a: { done: 'today' } };
  assert.equal(randomRecommendation(cards, records, undefined, () => 0).id, 'b');
  assert.equal(randomRecommendation(cards, records, 'b', () => 0).id, 'c');
  assert.equal(randomRecommendation(cards, { a: { done: 'today' }, b: { read: 'today' }, c: { done: 'today' } }, undefined, () => 0).id, 'b');
  assert.equal(randomRecommendation(cards, Object.fromEntries(cards.map(c => [c.id, { done: 'today' }])), 'a', () => 0).id, 'b');
  assert.equal(randomRecommendation([cards[0]], {}, 'a', () => 0).id, 'a');
  assert.equal(randomRecommendation([], {}), undefined);
});
test('133개 카드의 399개 점검 기준은 실제 질문과 정확히 연결된다', () => {
  const guides = JSON.parse(readFileSync(path.join(web, 'content/answer-guides.json'), 'utf8'));
  const contentDirectory = path.join(root, 'apps/api/src/main/resources/content');
  const slugs = readdirSync(contentDirectory).filter(name => name.endsWith('.md')).map(name => name.slice(0, -3));
  assert.equal(slugs.length, 133);
  assert.deepEqual(Object.keys(guides).sort(), slugs.sort());
  let questionCount = 0;
  for (const [slug, guide] of Object.entries(guides)) {
    const raw = readFileSync(path.join(root, `apps/api/src/main/resources/content/${slug}.md`), 'utf8');
    const questions = raw.split('---')[1].split('questions:\n')[1].trim().split('\n').map(line => JSON.parse(line.trim().slice(2)));
    assert.deepEqual(guide.questions.map(item => item.question), questions, slug);
    questionCount += guide.questions.length;
    for (const item of guide.questions) {
      assert.equal(item.points.length, 3);
      assert.ok(item.pitfall && item.followUp);
    }
    assert.ok(guide.sources.every(source => new URL(source.url).protocol === 'https:'));
  }
  assert.equal(questionCount, 399);
});
test('V8은 배포된 원본을 유지하고 기존 질문·카드 ID를 변경하지 않는다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const migration = readFileSync(path.join(directory, 'db/migration/V8__review_index_card.sql'), 'utf8');
  assert.equal(createHash('sha256').update(migration).digest('hex'), 'a42bb11741cffe26fec63b95306060b31299af0e84d7a0928ccecc6c431a80dd', '배포된 V8은 변경하지 않는다');
  assert.match(migration, /WHERE slug = 'database-01-index-explain' AND source = 'MANUAL'/);
  assert.doesNotMatch(migration, /DELETE FROM|UPDATE card_questions|SET id\s*=/i);
});

test('V21~V23은 검수한 88개 MANUAL 본문만 최신 Markdown과 일치하게 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const batches = [
    ['V21__review_logistics_04_09.sql', 6, /^logistics-0[4-9]-/],
    ['V22__review_ai_llm_01_15.sql', 15, /^ai-(?:0[1-9]|1[0-5])-/],
    ['V23__review_remaining_manual_cards.sql', 67, /^(?:backend-|cs-|database-|infra-|system-design-)/],
  ];
  const statement = /UPDATE cards\nSET content_md = (\$[A-Za-z0-9_]+\$)([\s\S]*?)\1\nWHERE slug = '([^']+)' AND source = 'MANUAL';/g;
  const seen = new Set();
  for (const [filename, expectedCount, slugPattern] of batches) {
    const sql = readFileSync(path.join(directory, 'db/migration', filename), 'utf8');
    const updates = [...sql.matchAll(statement)];
    assert.equal(updates.length, expectedCount, filename);
    assert.equal(sql.replace(/^--[^\n]*\n/gm, '').replace(statement, '').trim(), '', filename);
    for (const [, , body, slug] of updates) {
      assert.match(slug, slugPattern, slug);
      assert.equal(seen.has(slug), false, `중복 migration: ${slug}`);
      seen.add(slug);
      const source = readFileSync(path.join(directory, 'content', `${slug}.md`), 'utf8').split('---').slice(2).join('---').trim();
      assert.equal(body, source, `${filename}: ${slug}`);
    }
  }
  assert.equal(seen.size, 88);
});

// SQL 본문은 마크다운 코드 예제도 포함하므로 UPDATE 바깥 구조만 파싱한다.
test('V9는 배포된 원본을 유지하고 V14 후속 본문까지 원본과 연결된다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const sql = readFileSync(path.join(directory, 'db/migration/V9__review_existing_content.sql'), 'utf8');
  assert.equal(createHash('sha256').update(sql).digest('hex'), 'c5fa68863f1571117022189094bf99cc4ef3b89892da047bcc4c106ed61ca001', '배포된 V9는 변경하지 않는다');
  const followup = readFileSync(path.join(directory, 'db/migration/V11__review_event_content.sql'), 'utf8');
  const latest = new Map([...followup.matchAll(/UPDATE cards\nSET content_md = (\$event_review_\d+\$)([\s\S]*?)\1\nWHERE slug = '([^']+)' AND source = 'MANUAL';/g)].map(m => [m[3], m[2]]));
  const statements = [...sql.matchAll(/UPDATE cards\nSET content_md = (\$review_\d+\$)([\s\S]*?)\1\nWHERE slug = '([^']+)' AND source = 'MANUAL';/g)];
  const boundary = readFileSync(path.join(directory, 'db/migration/V12__review_service_boundaries.sql'), 'utf8');
  latest.set('backend-architecture-01-msa-vs-monolith', boundary.split('$boundary_review$')[1]);
  const storage = readFileSync(path.join(directory, 'db/migration/V13__review_storage_selection.sql'), 'utf8');
  latest.set('database-05-rdbms-vs-nosql', storage.split('$storage_selection$')[1]);
  const interview = readFileSync(path.join(directory, 'db/migration/V14__review_database_interview.sql'), 'utf8');
  latest.set('database-08-interview-index-lock', interview.split('$db_interview$')[1]);
  const expected = [
    'backend-02-concurrency',
    'backend-03-transaction',
    'backend-04-resilience-idempotency',
    'backend-07-interview-concurrency',
    'backend-architecture-01-msa-vs-monolith',
    'backend-architecture-03-event-driven',
    'backend-architecture-04-saga',
    'backend-architecture-06-outbox-idempotency',
    'backend-architecture-07-interview-saga',
    'backend-architecture-11-idempotent-consumer-design',
    'database-02-lock-isolation',
    'database-03-mvcc-internals',
    'database-05-rdbms-vs-nosql',
    'database-07-inventory-concurrency',
    'database-08-interview-index-lock',
    'infra-12-kubernetes-resource-management',
    'logistics-10-order-promise',
    'logistics-11-inventory-ledger',
    'logistics-12-sku-barcode-serial',
    'logistics-13-scan-event-correction-design',
    'logistics-14-carrier-gateway-design',
    'logistics-15-rocket-delivery-design',
    'logistics-16-realtime-dispatch-design',
    'logistics-17-fulfillment-operations-interview',
    'logistics-18-slotting-optimization',
    'logistics-19-event-pipeline-interview',
    'system-design-07-consistency-consensus',
    'system-design-17-replication-protocols',
    'system-design-18-distributed-clocks',
    'system-design-21-distributed-lock-design',
    'system-design-25-transaction-isolation',
    'system-design-26-message-queue-selection',
  ];
  assert.deepEqual(statements.map(match => match[3]).sort(), expected.sort());
  let remainder = sql;
  for (const [statement, , body, slug] of statements) {
    const source = readFileSync(path.join(directory, `content/${slug}.md`), 'utf8').split('---').slice(2).join('---').trim();
    assert.equal(latest.get(slug) ?? body, source, slug);
    remainder = remainder.replace(statement, '');
  }
  assert.equal(remainder.replace(/^--.*$/gm, '').trim(), '', '검수 본문 UPDATE 외 SQL은 허용하지 않는다');
});

test('V10은 Kubernetes 세 카드의 본문만 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const slugs = ['infra-08-kubernetes-networking', 'infra-09-kubernetes-storage', 'infra-11-kubernetes-troubleshooting-interview'];
  const expected = slugs.map((slug, i) => {
    const body = readFileSync(path.join(directory, `content/${slug}.md`), 'utf8').split('---').slice(2).join('---').trim();
    const tag = `$k8s_review_${i}$`;
    return `UPDATE cards\nSET content_md = ${tag}${body}${tag}\nWHERE slug = '${slug}' AND source = 'MANUAL';`;
  }).join('\n');
  const sql = readFileSync(path.join(directory, 'db/migration/V10__review_kubernetes_content.sql'), 'utf8');
  assert.equal(sql.replace(/^--.*$/gm, '').trim(), expected);
});

test('V11은 이벤트 두 카드의 본문만 정확히 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const slugs = ['backend-architecture-03-event-driven', 'backend-architecture-06-outbox-idempotency'];
  const expected = slugs.map((slug, i) => {
    const body = readFileSync(path.join(directory, `content/${slug}.md`), 'utf8').split('---').slice(2).join('---').trim();
    const tag = `$event_review_${i}$`;
    return `UPDATE cards\nSET content_md = ${tag}${body}${tag}\nWHERE slug = '${slug}' AND source = 'MANUAL';`;
  }).join('\n');
  const sql = readFileSync(path.join(directory, 'db/migration/V11__review_event_content.sql'), 'utf8');
  assert.equal(sql.replace(/^--.*$/gm, '').trim(), expected);
});

test('V12는 MSA 비교 본문만 반영하고 가용성 예제는 명시한 값을 계산한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const raw = readFileSync(path.join(directory, 'content/backend-architecture-01-msa-vs-monolith.md'), 'utf8');
  const body = raw.split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V12__review_service_boundaries.sql'), 'utf8');
  assert.equal(sql.replace(/^--.*$/gm, '').trim(), `UPDATE cards\nSET content_md = $boundary_review$${body}$boundary_review$\nWHERE slug = 'backend-architecture-01-msa-vs-monolith' AND source = 'MANUAL';`);
  const example = raw.match(/```python\n([\s\S]*?)```/)[1];
  assert.equal(execFileSync('python3', ['-c', example], { encoding: 'utf8' }).trim(), '99.5010%\n43.71 hours/year');
});

test('V13은 저장소 선택 본문만 반영하고 페이지 예제는 빈 중간 페이지를 건너뛴다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const raw = readFileSync(path.join(directory, 'content/database-05-rdbms-vs-nosql.md'), 'utf8');
  const body = raw.split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V13__review_storage_selection.sql'), 'utf8');
  assert.equal(sql.replace(/^--.*$/gm, '').trim(), `UPDATE cards\nSET content_md = $storage_selection$${body}$storage_selection$\nWHERE slug = 'database-05-rdbms-vs-nosql' AND source = 'MANUAL';`);
  const example = raw.match(/```python\n([\s\S]*?)```/)[1];
  const scenario = `
seen = []
def query(cursor):
    seen.append(cursor)
    if cursor is None:
        return {"Items": [1], "LastEvaluatedKey": {"PK": "a"}}
    if cursor == {"PK": "a"}:
        return {"Items": [], "LastEvaluatedKey": {"PK": "b"}}
    assert cursor == {"PK": "b"}
    return {"Items": [2]}
assert collect_pages(query) == [1, 2]
assert seen == [None, {"PK": "a"}, {"PK": "b"}]
assert collect_pages(lambda _: {"Items": [], "LastEvaluatedKey": {}}) == []
print("pagination regression passed")
`;
  assert.equal(execFileSync('python3', ['-c', example + scenario], { encoding: 'utf8' }).trim(), 'pagination regression passed');
});

test('V14는 DB 면접 본문만 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const body = readFileSync(path.join(directory, 'content/database-08-interview-index-lock.md'), 'utf8').split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V14__review_database_interview.sql'), 'utf8');
  assert.equal(sql.replace(/^--[^\n]*\n/, '').trim(), `UPDATE cards\nSET content_md = $db_interview$${body}$db_interview$\nWHERE slug = 'database-08-interview-index-lock' AND source = 'MANUAL';`);
});

test('V15는 I/O 다중화 본문만 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const body = readFileSync(path.join(directory, 'content/cs-07-io-multiplexing.md'), 'utf8').split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V15__review_io_multiplexing.sql'), 'utf8');
  assert.equal(sql.replace(/^--[^\n]*\n/, '').trim(), `UPDATE cards\nSET content_md = $io_review$${body}$io_review$\nWHERE slug = 'cs-07-io-multiplexing' AND source = 'MANUAL';`);
});

test('V16은 가상 메모리 본문을 반영하고 사본과 공유 매핑 예제가 실행된다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const raw = readFileSync(path.join(directory, 'content/cs-10-virtual-memory.md'), 'utf8');
  const body = raw.split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V16__review_virtual_memory.sql'), 'utf8');
  assert.equal(sql.replace(/^--[^\n]*\n/, '').trim(), `UPDATE cards\nSET content_md = $vm_review$${body}$vm_review$\nWHERE slug = 'cs-10-virtual-memory' AND source = 'MANUAL';`);
  const example = raw.match(/```python\n([\s\S]*?)```/)[1];
  execFileSync('python3', ['-c', example], { timeout: 5000 });
});

test('V17은 소켓 본문을 반영하고 Half-close 뒤 응답 수신을 재현한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const raw = readFileSync(path.join(directory, 'content/cs-08-socket-internals.md'), 'utf8');
  const body = raw.split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V17__review_socket_internals.sql'), 'utf8');
  assert.equal(sql.replace(/^--[^\n]*\n/, '').trim(), `UPDATE cards\nSET content_md = $socket_review$${body}$socket_review$\nWHERE slug = 'cs-08-socket-internals' AND source = 'MANUAL';`);
  execFileSync('python3', ['-c', raw.match(/```python\n([\s\S]*?)```/)[1]], { timeout: 10000 });
});

test('V18은 OMS 상태·부분 이행·결제 본문과 질문 해설을 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const slug = 'logistics-01-oms-order-management';
  const raw = readFileSync(path.join(directory, `content/${slug}.md`), 'utf8');
  const body = raw.split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V18__review_oms_order_lifecycle.sql'), 'utf8');
  assert.equal(sql.replace(/^--[^\n]*\n/, '').trim(), `UPDATE cards\nSET content_md = $oms_review$${body}$oms_review$\nWHERE slug = '${slug}' AND source = 'MANUAL';`);
  const guide = JSON.parse(readFileSync(path.join(web, 'content/answer-guides.json'), 'utf8'))[slug];
  const questions = raw.split('---')[1].split('questions:\n')[1].trim().split('\n').map(line => JSON.parse(line.trim().slice(2)));
  assert.deepEqual(guide.questions.map(item => item.question), questions);
  assert.match(body, /결과가 불명확하면/);
  assert.match(body, /PARTIALLY_FULFILLED/);
});

test('V19은 WMS 재고 차원·예약 경합·실사 본문과 질문 해설을 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const slug = 'logistics-02-wms-warehouse';
  const raw = readFileSync(path.join(directory, `content/${slug}.md`), 'utf8');
  const body = raw.split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V19__review_wms_inventory.sql'), 'utf8');
  assert.equal(sql.replace(/^--[^\n]*\n/, '').trim(), `UPDATE cards\nSET content_md = $wms_review$${body}$wms_review$\nWHERE slug = '${slug}' AND source = 'MANUAL';`);
  const guide = JSON.parse(readFileSync(path.join(web, 'content/answer-guides.json'), 'utf8'))[slug];
  const questions = raw.split('---')[1].split('questions:\n')[1].trim().split('\n').map(line => JSON.parse(line.trim().slice(2)));
  assert.deepEqual(guide.questions.map(item => item.question), questions);
  assert.match(body, /격리\/불량/);
  assert.match(body, /Cycle count/);
});

test('V20은 TMS 이벤트 원장·노선 수 가정·Kafka 보장과 질문 해설을 반영한다', () => {
  const directory = path.join(root, 'apps/api/src/main/resources');
  const slug = 'logistics-03-tms-transportation';
  const raw = readFileSync(path.join(directory, `content/${slug}.md`), 'utf8');
  const body = raw.split('---').slice(2).join('---').trim();
  const sql = readFileSync(path.join(directory, 'db/migration/V20__review_tms_transportation.sql'), 'utf8');
  assert.equal(sql.replace(/^--[^\n]*\n/, '').trim(), `UPDATE cards\nSET content_md = $tms_review$${body}$tms_review$\nWHERE slug = '${slug}' AND source = 'MANUAL';`);
  const guide = JSON.parse(readFileSync(path.join(web, 'content/answer-guides.json'), 'utf8'))[slug];
  const questions = raw.split('---')[1].split('questions:\n')[1].trim().split('\n').map(line => JSON.parse(line.trim().slice(2)));
  assert.deepEqual(guide.questions.map(item => item.question), questions);
  assert.match(body, /occurredAt/);
  assert.match(body, /1,225/);
  assert.match(body, /waybillId.*파티션/);
});


test('손상되거나 과거 기준을 포함한 점검 항목은 안전하게 복원한다', () => {
  assert.deepEqual(parseChecklist('{broken', ['현재 기준']), []);
  assert.deepEqual(parseChecklist('{"point":true}', ['현재 기준']), []);
  assert.deepEqual(parseChecklist('["현재 기준","과거 기준","현재 기준",3]', ['현재 기준']), ['현재 기준']);
});
test('긴 본문의 위치는 같은 폭에서 정확히, 폭이 바뀌면 구간 비율로 복원한다', () => {
  const position = { sectionId: 'section-핵심', offset: 1200, fraction: .4, viewportWidth: 390 };
  assert.deepEqual(parseReadingPosition(JSON.stringify(position)), position);
  assert.equal(parseReadingPosition('section-legacy'), null);
  assert.equal(parseReadingPosition('{"sectionId":"x","offset":-1,"fraction":0,"viewportWidth":390}'), null);
  assert.equal(parseReadingPosition(JSON.stringify({ ...position, fraction: 2 })), null);
  assert.equal(readingOffset(position, 5000, 390), 1200);
  assert.equal(readingOffset(position, 4000, 768), 1600);
  assert.equal(readingOffset(position, 400, 390), 400);
});
test('읽는 위치 저장은 기존 키를 유지하며 학습 기록 갱신 이벤트를 발생시키지 않는다', () => {
  const oldStorage = global.localStorage, oldWindow = global.window;
  const values = new Map(); let events = 0;
  global.localStorage = { setItem(key, value) { values.set(key, value); }, removeItem(key) { values.delete(key); } };
  global.window = { dispatchEvent() { events++; } };
  try {
    assert.equal(writeStorage('jobStudy::position::id', 'section-1', false), true);
    assert.equal(values.get('jobStudy::position::id'), 'section-1');
    assert.equal(events, 0);
    assert.equal(writeStorage('jobStudy::done::id', 'today'), true);
    assert.equal(events, 1);
  } finally { global.localStorage = oldStorage; global.window = oldWindow; }
});

test('133개 실제 마크다운 카드는 스텝 덱으로 빈 스텝·중복 ID 없이 분해되고 질문이 인터리빙된다', () => {
  const contentDirectory = path.join(root, 'apps/api/src/main/resources/content');
  const files = readdirSync(contentDirectory).filter(name => name.endsWith('.md')).sort();
  assert.equal(files.length, 133);
  let splitLongSections = 0;
  for (const file of files) {
    const raw = readFileSync(path.join(contentDirectory, file), 'utf8');
    const parts = raw.split('---');
    const fm = parts[1];
    const body = parts.slice(2).join('---').trim();
    const questions = fm.split('questions:\n')[1].trim().split('\n')
      .map((line, i) => ({ id: `q-${i}`, question: JSON.parse(line.trim().slice(2)), displayOrder: i }));
    const deck = buildCardDeck(body, questions, file);
    assert.ok(deck.conceptCount >= 2, `${file}: conceptCount=${deck.conceptCount}`);
    assert.equal(deck.questionCount, 3, file);
    assert.equal(deck.steps.at(-1).kind, 'summary', file);
    const ids = deck.steps.map(s => s.id);
    assert.equal(new Set(ids).size, ids.length, `중복 step id: ${file}`);
    for (const step of deck.steps) {
      if (step.kind === 'concept') {
        assert.ok(step.md.trim().length > 0, `빈 개념 스텝: ${file} ${step.title}`);
        if (step.parentTitle) splitLongSections++;
      }
    }
    // 개념이 3개 이상이면 첫 번째 질문은 마지막 개념 전에 인터리빙돼야 한다
    if (deck.conceptCount >= 3) {
      const firstQ = deck.steps.findIndex(s => s.kind === 'question');
      const lastC = deck.steps.map(s => s.kind).lastIndexOf('concept');
      assert.ok(firstQ > 0 && firstQ < lastC, `질문 인터리빙 실패: ${file} firstQ=${firstQ} lastC=${lastC}`);
    }
  }
  assert.ok(splitLongSections >= 10, `긴 섹션 분할 동작 확인: ${splitLongSections}`);
});

test('스텝 덱 진행 상태 파싱·복원 및 레거시 위치 호환성이 안전하게 동작한다', () => {
  const starterDeck = buildStarterDeck(STARTER_LESSONS[0]);
  assert.deepEqual(starterDeck.steps.map(s => s.kind), ['starter-concept', 'starter-question', 'summary']);

  const deck = buildCardDeck(
    '## 1. 첫째\n내용1\n## 2. 둘째\n내용2\n## 3. 셋째\n내용3\n',
    [
      { id: 'q1', question: 'Q1?', displayOrder: 0 },
      { id: 'q2', question: 'Q2?', displayOrder: 1 },
    ],
    '테스트',
  );
  // C=3, Q=2 -> C1, C2, Q1, C3, Q2, Summary
  assert.deepEqual(deck.steps.map(s => s.kind), ['concept', 'concept', 'question', 'concept', 'question', 'summary']);

  const saved = {
    stepId: deck.steps[2].id,
    stepIndex: 2,
    totalSteps: deck.steps.length,
    completedIds: [deck.steps[0].id, deck.steps[1].id],
    confusedIds: [deck.steps[1].id],
    viewMode: 'step',
    starterDeep: false,
  };
  assert.deepEqual(parseDeckProgress(JSON.stringify(saved)), saved);
  assert.equal(parseDeckProgress('{invalid'), null);
  assert.equal(parseDeckProgress('{"stepId":"","stepIndex":0,"totalSteps":3}'), null);
  assert.equal(resolveInitialStepIndex(deck.steps, saved, null), 2);
  assert.equal(resolveInitialStepIndex(deck.steps, null, 'complete'), 5);
  assert.equal(resolveInitialStepIndex(deck.steps, null, 'questions'), 2);
  assert.equal(resolveInitialStepIndex(deck.steps, null, sectionId('2. 둘째')), 1);

  const oldStorage = global.localStorage;
  const map = new Map([[deckProgressKey('c1'), JSON.stringify(saved)]]);
  global.localStorage = { getItem: (k) => map.get(k) ?? null };
  try {
    assert.deepEqual(readDeckSummary('c1'), { stepIndex: 2, totalSteps: 6, completedCount: 2, confusedCount: 1 });
    assert.equal(readDeckSummary('missing'), undefined);
  } finally {
    global.localStorage = oldStorage;
  }
});

test('133개 전체 카드의 532개 퀴즈(시나리오 2 + 빈칸 2)는 스키마와 품질 규칙을 모두 만족한다', () => {
  const bank = JSON.parse(readFileSync(path.join(web, 'content/quizzes.json'), 'utf8'));
  const contentDirectory = path.join(root, 'apps/api/src/main/resources/content');
  const slugs = readdirSync(contentDirectory).filter(name => name.endsWith('.md')).map(name => name.slice(0, -3)).sort();
  assert.deepEqual(Object.keys(bank).sort(), slugs);

  const seenIds = new Set();
  const answerDist = [0, 0, 0, 0];
  let total = 0;

  for (const slug of slugs) {
    const list = bank[slug];
    assert.equal(list.length, 4, `${slug}: 4문항 필요`);
    assert.equal(list.filter(q => q.type === 'scenario').length, 2, `${slug}: scenario 2문항 필요`);
    assert.equal(list.filter(q => q.type === 'blank').length, 2, `${slug}: blank 2문항 필요`);

    for (const q of list) {
      total++;
      assert.equal(seenIds.has(q.id), false, `중복 quiz id: ${q.id}`);
      seenIds.add(q.id);
      assert.ok(q.topic && q.topic.trim().length > 0, `${q.id}: topic 비어있음`);
      assert.ok(q.prompt && q.prompt.trim().length > 0, `${q.id}: prompt 비어있음`);
      assert.ok(q.explanation && q.explanation.trim().length > 0, `${q.id}: explanation 비어있음`);
      assert.equal(q.options.length, 4, `${q.id}: 보기 4개 필요`);
      assert.equal(new Set(q.options.map(o => o.trim())).size, 4, `${q.id}: 중복 보기`);
      for (const opt of q.options) {
        assert.ok(opt.trim().length > 0, `${q.id}: 빈 보기`);
        assert.equal(opt.includes('`') || opt.includes('**'), false, `${q.id}: 보기에 마크다운 기호 포함`);
      }
      assert.ok(Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex <= 3, `${q.id}: answerIndex 범위`);
      answerDist[q.answerIndex]++;
      if (q.type === 'blank') {
        assert.equal((q.prompt.match(/___/g) ?? []).length, 1, `${q.id}: blank prompt에 ___ 정확히 1개 필요`);
      }
    }
  }
  assert.equal(total, 532);
  // 정답 인덱스가 한 곳에 치우치지 않았는지 검증 (각 0..3 최소 10% 이상)
  for (let i = 0; i < 4; i++) {
    assert.ok(answerDist[i] >= 50, `answerIndex ${i} 편중: ${JSON.stringify(answerDist)}`);
  }
});

test('퀴즈 세션 구성(오늘의 10문제·오답노트·영역별), 빈칸 파싱 및 기록 파싱이 정확히 동작한다', () => {
  assert.deepEqual(splitBlankPrompt('캐시 만료 폭주를 막기 위해 ___ 기법을 쓴다.'), {
    before: '캐시 만료 폭주를 막기 위해 ',
    after: ' 기법을 쓴다.',
  });
  assert.equal(splitBlankPrompt('빈칸 없음'), null);

  assert.deepEqual(parseQuizRecords('{broken'), {});
  assert.deepEqual(parseQuizStreak('{broken'), { current: 0, best: 0 });
  assert.deepEqual(parseQuizStreak(JSON.stringify({ current: 4, best: 2 })), { current: 4, best: 4 });

  const pool = [
    { id: 'q1', slug: 's1', cardId: 'c1', cardTitle: 'C1', area: 'SYSTEM_DESIGN', difficulty: 3, type: 'scenario', topic: 'T1', prompt: 'P1', options: ['a','b','c','d'], answerIndex: 0, explanation: 'E1' },
    { id: 'q2', slug: 's1', cardId: 'c1', cardTitle: 'C1', area: 'SYSTEM_DESIGN', difficulty: 3, type: 'blank', topic: 'T2', prompt: 'A ___ B', options: ['a','b','c','d'], answerIndex: 1, explanation: 'E2' },
    { id: 'q3', slug: 's2', cardId: 'c2', cardTitle: 'C2', area: 'DATABASE', difficulty: 3, type: 'scenario', topic: 'T3', prompt: 'P3', options: ['a','b','c','d'], answerIndex: 2, explanation: 'E3' },
    { id: 'q4', slug: 's3', cardId: 'c3', cardTitle: 'C3', area: 'LOGISTICS', difficulty: 3, type: 'blank', topic: 'T4', prompt: 'X ___ Y', options: ['a','b','c','d'], answerIndex: 3, explanation: 'E4' },
  ];
  const records = {
    q1: { selectedIndex: 1, correct: false, attempts: 1, wrongCount: 1, updatedAt: '2026-12-10T01:00:00Z' },
    q3: { selectedIndex: 2, correct: true, attempts: 1, wrongCount: 0, updatedAt: '2026-12-10T02:00:00Z' },
  };
  const stats = computeQuizStats(pool, records, { current: 1, best: 3 });
  assert.equal(stats.total, 4);
  assert.equal(stats.solved, 2);
  assert.equal(stats.correct, 1);
  assert.equal(stats.wrongCount, 1);
  assert.equal(stats.accuracy, 50);

  const wrongSession = selectQuizSession(pool, records, { mode: 'wrong' });
  assert.deepEqual(wrongSession.map(q => q.id), ['q1']);

  const dailySession = selectQuizSession(pool, records, { mode: 'daily', count: 3, seed: 42 });
  assert.equal(dailySession.length, 3);
  assert.equal(dailySession[0].id, 'q1', '오답 문제가 최우선으로 포함돼야 한다');

  const blankOnly = selectQuizSession(pool, records, { mode: 'random', type: 'blank', count: 10, seed: 42 });
  assert.ok(blankOnly.every(q => q.type === 'blank'));

  // 퀴즈가 주입되면 스텝 덱에 quiz 스텝이 인터리빙된다
  const deckWithQuiz = buildCardDeck(
    '## 1. 첫째\n내용1\n## 2. 둘째\n내용2\n',
    [{ id: 'eq1', question: 'Q?', displayOrder: 0 }],
    '테스트',
    pool.slice(0, 2),
  );
  assert.equal(deckWithQuiz.quizCount, 2);
  assert.deepEqual(deckWithQuiz.steps.map(s => s.kind), ['concept', 'quiz', 'concept', 'quiz', 'summary']);
});

test('5개 학습 코스의 모든 슬러그가 실존하며 코스 진행률과 연관 카드를 정확히 계산한다', () => {
  const contentDirectory = path.join(root, 'apps/api/src/main/resources/content');
  const slugs = new Set(readdirSync(contentDirectory).filter(name => name.endsWith('.md')).map(name => name.slice(0, -3)));
  const bank = JSON.parse(readFileSync(path.join(web, 'content/quizzes.json'), 'utf8'));

  assert.equal(STUDY_TRACKS.length, 5);
  for (const track of STUDY_TRACKS) {
    assert.equal(new Set(track.slugs).size, track.slugs.length, `${track.id}: 중복 슬러그`);
    for (const slug of track.slugs) {
      assert.ok(slugs.has(slug), `${track.id}: 존재하지 않는 슬러그 ${slug}`);
      assert.ok(Array.isArray(bank[slug]) && bank[slug].length > 0, `${track.id}: 퀴즈 없음 ${slug}`);
    }
  }

  const coreTrack = getTrackById('core-backend');
  const fakeCards = coreTrack.slugs.map((slug, idx) => ({
    id: `id-${idx}`,
    area: slug.startsWith('database-') ? 'DATABASE' : 'BACKEND_DEV',
    mode: 'CONCEPT',
    title: slug,
    slug,
    summary: null,
    coach: null,
    difficulty: 3,
    tags: ['API', 'DB'],
    publishedAt: null,
  }));
  const records = { 'id-0': { done: '2026-12-15' } };
  const progress = computeTrackProgress(coreTrack, fakeCards, records);
  assert.equal(progress.total, coreTrack.slugs.length);
  assert.equal(progress.doneCount, 1);
  assert.equal(progress.nextCard.slug, coreTrack.slugs[1]);
  assert.equal(progress.completed, false);

  const related = relatedCardsFor(coreTrack.slugs[0], fakeCards, records, 3);
  assert.equal(related.length, 3);
  assert.ok(related.every(c => c.slug !== coreTrack.slugs[0]));
  assert.equal(related[0].slug, coreTrack.slugs[1]);

  assert.equal(recommendTrackForWeakAreas(['LOGISTICS', 'SYSTEM_DESIGN']), 'logistics-senior');
  assert.equal(recommendTrackForWeakAreas(['AI']), 'ai-backend-10');
  assert.equal(recommendTrackForWeakAreas(['DATABASE']), 'concurrency-db-10');
});

test('일일 학습 스트릭과 오늘의 3분 루틴 구성이 날짜 경계·오답 우선순위를 정확히 반영한다', () => {
  const oldStorage = global.localStorage;
  const oldWindow = global.window;
  const store = new Map();
  let events = 0;
  global.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  global.window = { dispatchEvent() { events++; } };
  try {
    const day1 = new Date(2026, 11, 13, 9, 0);
    const day2 = new Date(2026, 11, 14, 9, 0);
    const day3 = new Date(2026, 11, 15, 9, 0);
    recordStudyActivity(day1);
    recordStudyActivity(day2);
    const streakBeforeToday = computeDailyStreak(JSON.parse(store.get('jobStudy::dailyActivity')), day3);
    assert.equal(streakBeforeToday.currentDays, 2);
    assert.equal(streakBeforeToday.studiedToday, false);
    assert.equal(streakBeforeToday.recent7Days.length, 7);

    recordStudyActivity(day3);
    recordStudyActivity(day3);
    const streakToday = computeDailyStreak(JSON.parse(store.get('jobStudy::dailyActivity')), day3);
    assert.equal(streakToday.currentDays, 3);
    assert.equal(streakToday.bestDays, 3);
    assert.equal(streakToday.todayCount, 2);
    assert.equal(streakToday.studiedToday, true);
    assert.ok(events >= 4);

    const broken = computeDailyStreak({ dates: [localDateKey(day1)], todayCount: 1, lastDate: localDateKey(day1) }, day3);
    assert.equal(broken.currentDays, 0);
  } finally {
    global.localStorage = oldStorage;
    global.window = oldWindow;
  }

  const track = getTrackById('core-backend');
  const cards = track.slugs.map((slug, i) => ({
    id: `c-${i}`, area: 'BACKEND_DEV', mode: 'CONCEPT', title: slug, slug, summary: '요약', coach: null, difficulty: 3, tags: ['t'], publishedAt: null,
  }));
  const quizEntries = track.slugs.slice(0, 4).map((slug, i) => ({
    id: `q-${i}`, slug, cardId: `c-${i}`, cardTitle: slug, area: 'BACKEND_DEV', difficulty: 3,
    type: 'scenario', topic: `T${i}`, prompt: `P${i}`, options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'E',
  }));
  const plan = buildDailyRoutine({
    cards,
    records: {},
    activeTrack: track,
    quizEntries,
    quizRecords: { 'q-2': { selectedIndex: 1, correct: false, attempts: 1, wrongCount: 1, updatedAt: '2026-12-15T00:00:00Z' } },
    seed: 100,
  });
  assert.equal(plan.quizzes.length, 3);
  assert.equal(plan.quizzes[0].id, 'q-2', '오답 문항이 루틴 퀴즈 첫 번째로 우선 포함돼야 한다');
  assert.equal(plan.card.slug, track.slugs[0]);
  assert.equal(plan.reason, 'track');
  assert.equal(plan.estimatedMinutes, 3);
});

test('3분 진단 문항 선정(8영역), 점수/추천 코스 산출, 결과 파싱이 정확히 동작한다', () => {
  const bank = JSON.parse(readFileSync(path.join(web, 'content/quizzes.json'), 'utf8'));
  const entries = [];
  for (const [slug, qs] of Object.entries(bank)) {
    const area = slug.startsWith('system-design-') ? 'SYSTEM_DESIGN'
      : slug.startsWith('logistics-') ? 'LOGISTICS'
      : slug.startsWith('backend-architecture-') ? 'BACKEND_ARCHITECTURE'
      : slug.startsWith('backend-') ? 'BACKEND_DEV'
      : slug.startsWith('database-') ? 'DATABASE'
      : slug.startsWith('infra-') ? 'INFRA'
      : slug.startsWith('cs-') ? 'CS'
      : 'AI';
    for (const q of qs) {
      entries.push({ ...q, slug, cardId: `cid-${slug}`, cardTitle: slug, area, difficulty: 3 });
    }
  }
  const selected = selectDiagnosticQuestions(entries);
  assert.equal(selected.length, 8);
  assert.deepEqual(selected.map(q => q.area), DIAGNOSTIC_AREA_ORDER);

  // 모두 정답
  const allRight = Object.fromEntries(selected.map(q => [q.id, q.answerIndex]));
  const perfect = evaluateDiagnostic(selected, allRight, '2026-12-15T12:00:00Z');
  assert.equal(perfect.overallPct, 100);
  assert.equal(perfect.weakAreas.length, 0);
  assert.equal(perfect.recommendedTrackId, 'system-design-15');

  // 물류+시스템 디자인만 오답
  const logisticsWeak = { ...allRight, [selected[0].id]: (selected[0].answerIndex + 1) % 4, [selected[1].id]: (selected[1].answerIndex + 1) % 4 };
  const logiEval = evaluateDiagnostic(selected, logisticsWeak);
  assert.deepEqual(logiEval.weakAreas, ['SYSTEM_DESIGN', 'LOGISTICS']);
  assert.equal(logiEval.recommendedTrackId, 'logistics-senior');

  // 유효성 복원/거부
  assert.deepEqual(parseDiagnosticResult(JSON.stringify(logiEval)), logiEval);
  assert.equal(parseDiagnosticResult('{broken'), null);
  assert.equal(parseDiagnosticResult(JSON.stringify({ ...logiEval, version: 99 })), null);
});

test('전체 133개 카드에서 Quick Bite 요약·핵심 3포인트·워밍업 퀴즈가 정상 추출된다', () => {
  const contentDirectory = path.join(root, 'apps/api/src/main/resources/content');
  const guides = JSON.parse(readFileSync(path.join(web, 'content/answer-guides.json'), 'utf8'));
  const bank = JSON.parse(readFileSync(path.join(web, 'content/quizzes.json'), 'utf8'));
  const files = readdirSync(contentDirectory).filter(name => name.endsWith('.md')).sort();
  assert.equal(files.length, 133);

  let diagramCards = 0;
  for (const file of files) {
    const slug = file.slice(0, -3);
    const raw = readFileSync(path.join(contentDirectory, file), 'utf8');
    const parts = raw.split('---');
    const fm = parts[1];
    const body = parts.slice(2).join('---').trim();
    const titleMatch = fm.match(/^title:\s*(.+)$/m);
    const summaryMatch = fm.match(/^summary:\s*(.+)$/m);
    const title = titleMatch ? titleMatch[1].trim().replace(/^"|"$/g, '') : slug;
    const summary = summaryMatch ? summaryMatch[1].trim().replace(/^"|"$/g, '') : null;

    const qb = extractQuickBite({ title, summary, contentMd: body }, bank[slug], guides[slug]);
    assert.ok(qb.takeaway && qb.takeaway.length > 0, `${slug}: takeaway 비어 있음`);
    assert.ok(qb.keyPoints.length >= 1 && qb.keyPoints.length <= 3, `${slug}: keyPoints 길이=${qb.keyPoints.length}`);
    assert.ok(qb.warmupQuiz && qb.warmupQuiz.options.length === 4, `${slug}: warmupQuiz 없음`);
    if (qb.keyDiagramSource) diagramCards++;
  }
  assert.ok(diagramCards >= 100, `Mermaid 다이어그램 추출 수 부족: ${diagramCards}`);
});

test('학습 기록 JSON 백업/복원은 jobStudy:: 키만 안전하게 다루고 손상·오염 입력을 거부한다', () => {
  const oldStorage = global.localStorage;
  const oldWindow = global.window;
  const data = new Map([
    ['jobStudy::activeTrack', 'core-backend'],
    ['jobStudy::done::c1', '2026-12-15'],
    ['unrelated::secret', 'should-not-export'],
  ]);
  let events = 0;
  global.localStorage = {
    get length() { return data.size; },
    key: (i) => Array.from(data.keys())[i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
  global.window = { dispatchEvent() { events++; } };
  try {
    const rawBackup = exportStudyBackup('2026-12-15T12:00:00Z');
    const parsed = JSON.parse(rawBackup);
    assert.equal(parsed.version, STUDY_BACKUP_VERSION);
    assert.equal(parsed.entries['jobStudy::activeTrack'], 'core-backend');
    assert.equal(parsed.entries['unrelated::secret'], undefined);

    data.clear();
    const res = importStudyBackup(rawBackup);
    assert.equal(res.ok, true);
    assert.equal(res.restoredCount, 2);
    assert.equal(data.get('jobStudy::activeTrack'), 'core-backend');
    assert.equal(events, 1);

    assert.equal(parseStudyBackup('{bad').ok, false);
    assert.equal(parseStudyBackup(JSON.stringify({ version: 2, exportedAt: 'x', entries: {} })).ok, false);
    assert.equal(parseStudyBackup(JSON.stringify({ version: 1, exportedAt: 'x', entries: { 'other::key': '1' } })).ok, false);
    assert.equal(importStudyBackup('{"version":1,"exportedAt":"x","entries":{"__proto__":"evil"}}').ok, false);
  } finally {
    global.localStorage = oldStorage;
    global.window = oldWindow;
  }
});
