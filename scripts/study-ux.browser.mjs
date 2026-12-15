import { chromium } from '../apps/web/node_modules/playwright/index.mjs';
import { expect as baseExpect } from '../apps/web/node_modules/@playwright/test/index.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
const base = process.env.WEB_BASE || 'http://localhost:3000';
const api = process.env.API_BASE || base + '/api/study';
const cardsPath = process.env.API_BASE ? '/api/v1/cards' : '/cards';
const output = process.env.UX_ARTIFACTS || '/tmp/jobstudy-study-ux';
await mkdir(output, { recursive: true });
const expect = baseExpect.configure({ timeout: 15000 });
const apiJson = url => JSON.parse(execFileSync('curl', ['-fsS', '--retry', '2', '--max-time', '30', url], { encoding: 'utf8', timeout: 100000 }));
let cards = [], cursor;
do {
  const feed = apiJson(`${api}${cardsPath}?limit=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
  cards.push(...feed.items); cursor = feed.nextCursor;
} while (cursor);
const starter = cards.find(c => c.slug === 'backend-01-api-design');
const nextStarter = cards.find(c => c.slug === 'database-01-index-explain');
const regular = cards.find(c => c.slug === 'backend-03-transaction');
const details = apiJson(`${api}${cardsPath}/${regular.id}`);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined), headless: true });
const results = [];
function record(result) { results.push(result); console.log("PASS", result.flow, result.width ?? ""); }
async function page(width = 390) { const context = await browser.newContext({ viewport: { width, height: 844 } }); return { context, page: await context.newPage() }; }
async function home(p) { await p.goto(base); await expect(p.locator('.home-focus')).toHaveAttribute('aria-busy', 'false'); }
async function at(p, card) { await p.goto(`${base}/cards/${card.id}`); await expect(p.locator('.deck-seg-bar')).toBeVisible(); }
try {
  // Starting point is visible in the first mobile screen, with an accessible tap target.
  for (const width of [320, 390, 768, 1280]) {
    const { context, page: p } = await page(width); await home(p);
    const geometry = await p.locator('.home-focus-cta').evaluate(el => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, height: el.clientHeight, pageWidth: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
    assert.ok(geometry.bottom < 770, `CTA below first screen at ${width}: ${JSON.stringify(geometry)}`);
    assert.ok(geometry.height >= 44); assert.ok(geometry.pageWidth <= geometry.width + 1);
    await expect(p.locator('.home-focus-cta')).toHaveAttribute('href', new RegExp(starter.id));
    if (width === 390) await p.screenshot({ path: `${output}/home-after.png` });
    record({ flow: 'home-primary', width, ...geometry }); await context.close();
  }
  {
    const { context, page: p } = await page(320);
    let releaseCatalog;
    let catalogRequested = false;
    const waiting = new Promise(resolve => { releaseCatalog = resolve; });
    await p.route('**/api/study/cards?**', async route => {
      catalogRequested = true;
      await waiting;
      await route.continue();
    });
    try {
      await p.goto(base);
      await expect.poll(() => catalogRequested).toBe(true);
      const start = p.getByRole('link', { name: '이 한 장 시작하기' });
      await expect(start).toHaveAttribute('href', new RegExp(starter.id));
      await expect(p.getByRole('navigation', { name: '학습 현황' }).getByText('—').first()).toBeVisible();
      await start.focus();
      await p.keyboard.press('Tab');
      await expect(p.getByRole('searchbox', { name: '배우고 싶은 주제 찾기' })).toBeFocused();
      await start.focus();
      await p.keyboard.press('Enter');
      await expect(p.locator('.deck-seg-bar')).toBeVisible();
      await expect(p.locator('.starter-takeaway')).toBeVisible();
      record({ flow: 'start-with-catalog-pending-via-keyboard', passed: true });
    } finally {
      releaseCatalog();
      await p.unrouteAll({ behavior: 'wait' });
      await context.close();
    }
  }
  {
    const { context, page: p } = await page();
    await p.route('**/api/study/cards?**', route => route.abort('failed'));
    await p.goto(base); await expect(p.locator('.catalog-status[role="alert"]')).toBeVisible();
    await expect(p.locator('.home-focus')).toHaveAttribute('aria-busy', 'false');
    await p.unroute('**/api/study/cards?**'); await p.getByRole('button', { name: '다시 시도', exact: true }).click();
    await expect(p.locator('.home-focus-cta')).toHaveAttribute('href', new RegExp(starter.id));
    record({ flow: 'catalog-failure-and-retry', passed: true }); await context.close();
  }
  {
    // Starter card step-deck: step 1 concept -> step 2 recall (persist across reload) -> step 3 summary -> complete -> next starter
    const { context, page: p } = await page(); await home(p); await p.locator('.home-focus-cta').click();
    await expect(p.locator('.starter-takeaway')).toBeVisible();
    await p.locator('.deck-dock-primary').click();
    const input = p.getByRole('textbox', { name: '떠올린 답변', exact: true });
    await expect(input).toBeVisible();
    await input.fill('주문 한 건은 GET /orders/{id}로 조회한다.');
    await p.reload();
    await expect(input).toHaveValue('주문 한 건은 GET /orders/{id}로 조회한다.');
    await p.getByText('예시 답과 비교하기', { exact: true }).click(); await expect(p.locator('.quick-answer')).toBeVisible();
    await p.locator('.deck-dock-primary').click();
    await p.getByRole('button', { name: '복습에 저장', exact: true }).click();
    assert.equal(await p.evaluate(id => localStorage.getItem(`jobStudy::mastery::${id}`), starter.id), 'review');
    await p.getByRole('button', { name: '✓ 복습에 저장됨 · 해제', exact: true }).click();
    assert.equal(await p.evaluate(id => localStorage.getItem(`jobStudy::mastery::${id}`), starter.id), null);
    await p.getByRole('button', { name: '학습 완료로 표시', exact: true }).first().click();
    assert.ok(await p.evaluate(id => localStorage.getItem(`jobStudy::done::${id}`), starter.id));
    const returnStarted = Date.now();
    await p.locator('.completion-next').getByRole('link', { name: '다음 학습 고르기 →', exact: true }).click();
    await expect(p.locator('.home-focus')).toHaveAttribute('aria-busy', 'false');
    await expect(p.locator('.home-focus-cta')).toHaveAttribute('href', new RegExp(nextStarter.id));
    record({ flow: 'starter-step-deck-save-complete-next', passed: true, returnReadyMs: Date.now() - returnStarted }); await context.close();
  }
  {
    // Regular card step-deck: tap-to-reveal callout, confused marking, interleaved tap quiz + reload persistence, summary review + essay question restore, home resume progress
    const { context, page: p } = await page(); await p.goto(base + '/manifest.webmanifest');
    await p.evaluate(({ card, question }) => localStorage.setItem(`jobStudy::ans::${card}::${question}`, '이전에 저장한 답변'), { card: regular.id, question: details.questions[0].id });
    await at(p, regular);
    // Step 1: check tap-to-reveal callout if present, mark step 1 confused and advance
    const callout = p.locator('.step-callout').first();
    if (await callout.count()) {
      assert.equal(await callout.getAttribute('open'), null, 'callout starts collapsed in step mode');
      await callout.locator('summary').click();
      await expect(callout).toHaveAttribute('open', '');
    }
    await p.locator('.deck-dock-confused').click();
    await expect(p.locator('.deck-seg').first()).toHaveClass(/is-confused/);

    // Advance until first interleaved tap quiz appears
    for (let guard = 0; guard < 12; guard++) {
      if (await p.locator('.quiz-card .quiz-option').first().isVisible()) break;
      await p.locator('.deck-dock-primary').click();
    }
    await expect(p.locator('.quiz-card .quiz-option')).toHaveCount(4);
    await p.locator('.quiz-card .quiz-option').first().click();
    await expect(p.locator('.quiz-feedback')).toBeVisible();
    await p.screenshot({ path: `${output}/step-quiz-390.png` });

    // Return home mid-card and verify step progress & direct step resume with saved quiz answer
    await home(p);
    await expect(p.locator('.home-focus-footer')).toContainText(/스텝 진행 중/);
    await p.locator('.home-focus-cta').click();
    await expect(p.locator('.quiz-feedback')).toBeVisible();

    // Open step drawer and jump to summary step
    await p.locator('.deck-map-toggle').click();
    await expect(p.locator('#deck-step-drawer')).toBeVisible();
    await p.locator('.deck-drawer-item').last().click();
    await expect(p.locator('.deck-confused-chip').first()).toBeVisible();

    // Expand optional essay questions on summary and verify legacy answer restored
    await p.locator('.deck-essay-questions > summary').click();
    await p.getByRole('button', { name: /질문 1/ }).click();
    const essayInput = p.getByRole('textbox', { name: 'Q1 답변', exact: true });
    await expect(essayInput).toHaveValue('이전에 저장한 답변');
    await essayInput.fill('MVCC의 문장별 스냅샷과 트랜잭션 경계를 구분한다.');

    await p.getByRole('button', { name: '힌트가 있으면 설명 가능', exact: true }).click();
    await p.locator('.deck-summary-card').getByRole('button', { name: '학습 완료로 표시', exact: true }).click();
    await p.locator('.completion-next').getByRole('link', { name: '내 복습 목록', exact: true }).click();
    const review = p.locator('.feed a.card').filter({ has: p.getByRole('heading', { name: regular.title, exact: true }) });
    await expect(review).toBeVisible(); await review.click(); await expect(p.locator('a.back')).toHaveAttribute('href', /view=review/);
    record({ flow: 'step-deck-interleaved-quiz-confused-resume-review', passed: true }); await context.close();
  }
  {
    // Dedicated /quiz hub: lobby stats, start daily 10, answer option -> instant feedback, navigate & result
    const { context, page: p } = await page(390);
    await home(p);
    await p.locator('.home-quiz-banner').getByRole('link', { name: '오늘의 10문제 →', exact: true }).click();
    await expect(p.locator('.quiz-runner')).toBeVisible();
    await expect(p.locator('.quiz-card .quiz-option')).toHaveCount(4);
    await p.locator('.quiz-card .quiz-option').first().click();
    await expect(p.locator('.quiz-feedback')).toBeVisible();
    await p.screenshot({ path: `${output}/quiz-hub-runner-390.png` });
    await p.locator('.deck-dock-primary').click();
    await expect(p.locator('.quiz-index-label')).toHaveText('2 / 10');
    await p.getByRole('button', { name: '← 퀴즈 로비', exact: true }).click();
    await expect(p.locator('.quiz-lobby')).toBeVisible();
    await expect(p.locator('.quiz-stat-card').first()).toContainText('1/');
    record({ flow: 'dedicated-quiz-hub-daily-runner-and-stats', passed: true }); await context.close();
  }
  {
    // Mode toggle to Full View preserves scrollable reading progress & switches back cleanly to Step Mode
    const { context, page: p } = await page(); await at(p, regular);
    await p.locator('.deck-dock-primary').click(); // move to step 2
    await p.getByRole('tab', { name: '전체 보기', exact: true }).click();
    await expect(p.locator('.deck-full-view')).toBeVisible();
    await expect(p.locator('#questions')).toBeVisible();
    await p.locator('#questions').scrollIntoViewIfNeeded();
    await expect(p.locator('.dock-primary')).toContainText('이해도 기록');
    await p.getByRole('tab', { name: '스텝 학습', exact: true }).click();
    await expect(p.locator('.deck-seg').nth(1)).toHaveClass(/is-current/);
    record({ flow: 'step-and-full-view-mode-switch', passed: true }); await context.close();
  }
  {
    // Legacy heading position key maps to corresponding step automatically
    const { context, page: p } = await page(); await p.goto(base + '/manifest.webmanifest');
    await p.evaluate(({ id }) => { localStorage.setItem(`jobStudy::position::${id}`, 'complete'); }, { id: regular.id });
    await at(p, regular);
    await expect(p.locator('.deck-summary-card')).toBeVisible();
    record({ flow: 'legacy-position-maps-to-step', passed: true }); await context.close();
  }
  {
    const { context, page: p } = await page();
    const response = await p.request.get(base + '/api/study/cards?area=DATABASE&limit=2&upstream=https://example.invalid');
    assert.equal(response.status(), 200); const feed = await response.json(); assert.equal(feed.items.length, 2); assert.ok(feed.items.every(c => c.area === 'DATABASE'));
    assert.equal((await p.request.get(base + '/api/study/cards/not-a-uuid')).status(), 400);
    assert.equal((await p.request.post(base + '/api/study/cards')).status(), 405);
    record({ flow: 'same-origin-public-read-only-card-proxy', passed: true }); await context.close();
  }
  {
    const { context, page: p } = await page();
    await context.addInitScript(() => { Storage.prototype.setItem = function () { throw new DOMException('blocked', 'QuotaExceededError'); }; });
    await at(p, starter);
    await p.locator('.deck-dock-primary').click();
    const input = p.getByRole('textbox', { name: '떠올린 답변', exact: true });
    await input.fill('저장 실패 시에도 화면의 답변은 유지한다.');
    await expect(p.locator('.recall-save')).toContainText('저장하지 못했어요');
    await expect(input).toHaveValue('저장 실패 시에도 화면의 답변은 유지한다.');
    record({ flow: 'storage-failure-keeps-draft-with-error', passed: true }); await context.close();
  }
  {
    const { context, page: p } = await page(320); await at(p, regular); await p.emulateMedia({ colorScheme: 'dark' }); await p.reload();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
    // Jump to first quiz step via drawer
    await p.locator('.deck-map-toggle').click();
    await p.locator('.deck-drawer-item').filter({ hasText: '퀴즈 1:' }).click();
    await expect(p.locator('.quiz-card .quiz-option').first()).toBeVisible();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
    await p.screenshot({ path: `${output}/quiz-dark-320.png` });
    // Also verify /quiz lobby at 320px dark mode has no horizontal overflow
    await p.goto(base + '/quiz');
    await expect(p.locator('.quiz-lobby')).toBeVisible();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
    record({ flow: 'dark-small-mobile-quiz-step-and-hub', passed: true }); await context.close();
  }
  for (const width of [320, 1280]) {
    const { context, page: p } = await page(width);
    await p.emulateMedia({ colorScheme: width === 320 ? 'dark' : 'light' });
    await p.goto(base + '/?view=explore');
    const filter = p.getByRole('button', { name: '필터', exact: true });
    await filter.click();
    const close = p.getByRole('dialog').getByRole('button', { name: '닫기', exact: true });
    for (const button of [filter, close]) {
      const size = await button.evaluate(el => {
        const style = getComputedStyle(el);
        return { width: el.offsetWidth, height: el.offsetHeight, padding: parseFloat(style.paddingInlineStart) };
      });
      assert.ok(size.width >= 44 && size.height >= 44 && size.padding >= 8, JSON.stringify(size));
    }
    await close.click();

    await at(p, starter);
    const badge = p.locator('.detail .meta .badge').first();
    await expect(badge).toHaveCSS('display', 'flex');
    await expect(badge).toHaveCSS('white-space', 'nowrap');

    await p.goto(base + '/interview');
    await p.getByLabel('주제', { exact: true }).fill('트랜잭션');
    const prepare = p.getByRole('button', { name: '무료 면접 프롬프트 만들기' });
    assert.ok(await prepare.evaluate(el => parseFloat(getComputedStyle(el).marginTop) >= 12));
    await prepare.click();
    const handoff = p.locator('.handoff-actions');
    await expect(handoff.getByRole('button', { name: '프롬프트 복사' })).toBeVisible();
    if (width === 320) {
      const widths = await handoff.locator('button').evaluateAll(buttons => buttons.map(el => el.offsetWidth));
      assert.equal(widths[0], widths[1]);
    }
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
    record({ flow: 'astryx-control-spacing', width });
    await context.close();
  }
  {
    const { context, page: p } = await page(390);
    try {
      await home(p);
      await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await p.locator('.home-focus-cta').click();
      const card = p.locator('.detail h1');
      await expect(card).toBeVisible();
      const title = await card.innerText();
      await p.getByRole('button', { name: '오프라인에 저장', exact: true }).click();
      await expect(p.locator('.offline-card-action > [role=status]')).toContainText('저장했어요');
      await context.setOffline(true);
      await p.goto(base);
      await p.getByRole('link', { name: title, exact: true }).click();
      await expect(card).toHaveText(title);
      await p.locator('.deck-dock-primary').click();
      const input = p.getByRole('textbox', { name: '떠올린 답변', exact: true });
      await input.fill('오프라인에서 작성한 답변');
      await expect(p.locator('.recall-save')).toContainText('저장됨');
      await p.reload();
      await expect(input).toHaveValue('오프라인에서 작성한 답변');
      record({ flow: 'save-open-and-answer-offline-after-client-navigation', passed: true });
    } finally {
      await context.close();
    }
  }
  {
    // 14. 3분 백엔드 실력 진단: 8문항 풀이 -> 리포트 -> 추천 코스 활성화 -> 홈 반영
    const { context, page: p } = await page(390);
    try {
      await p.goto(base + '/diagnostic');
      await expect(p.locator('.diag-intro-card')).toBeVisible();
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      await p.getByRole('button', { name: '진단 시작하기 (8문항) →', exact: true }).click();
      for (let i = 0; i < 8; i++) {
        await expect(p.locator('.quiz-card .quiz-option')).toHaveCount(4);
        await p.locator('.quiz-card .quiz-option').first().click();
        await expect(p.locator('.quiz-feedback')).toBeVisible();
        await p.locator('.deck-dock-primary').click();
      }
      await expect(p.locator('.diag-score-pct')).toBeVisible();
      await expect(p.locator('.diag-area-row')).toHaveCount(8);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      await p.getByRole('button', { name: '이 코스 시작하기 →', exact: true }).click();
      await expect(p.locator('.home-focus')).toHaveAttribute('aria-busy', 'false');
      await expect(p.locator('.track-active-card')).toBeVisible();
      await expect(p.locator('.home-diagnostic-card')).toContainText('진단 리포트 보기 →');
      record({ flow: 'diagnostic-8q-report-and-activate-track', passed: true });
    } finally {
      await context.close();
    }
  }
  {
    // 15. 오늘의 3분 루틴: 워밍업 3문제 -> 추천 카드 확인 -> 루틴 완료 -> 스트릭 저장
    const { context, page: p } = await page(390);
    try {
      await p.goto(base + '/routine');
      await expect(p.locator('.routine-shell .quiz-card .quiz-option')).toHaveCount(4);
      for (let guard = 0; guard < 5; guard++) {
        if (await p.locator('.routine-card-preview').isVisible()) break;
        await p.locator('.quiz-card .quiz-option').first().click();
        await expect(p.locator('.quiz-feedback')).toBeVisible();
        await p.locator('.deck-dock-primary').click();
      }
      await expect(p.locator('.routine-card-preview')).toBeVisible();
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      await p.locator('.routine-card-actions').getByRole('button', { name: '오늘 루틴 완료하기 ✓', exact: true }).click();
      await expect(p.locator('.routine-done-card')).toBeVisible();
      await expect(p.locator('.routine-day-dot.is-active').first()).toBeVisible();
      assert.ok(await p.evaluate(() => Boolean(localStorage.getItem('jobStudy::dailyActivity'))));
      record({ flow: 'daily-routine-3min-and-streak', passed: true });
    } finally {
      await context.close();
    }
  }
  {
    // 16. 2분 요약(Quick Bite) 모드, 워밍업 퀴즈, 심화 전환 및 연관 카드 노출
    const { context, page: p } = await page(320);
    try {
      await p.goto(`${base}/cards/${regular.id}?mode=quick`);
      await expect(p.locator('.quickbite-view')).toBeVisible();
      await expect(p.locator('.quickbite-takeaway')).toBeVisible();
      const pointCount = await p.locator('.quickbite-point').count();
      assert.ok(pointCount >= 1 && pointCount <= 3, `unexpected keyPoints count: ${pointCount}`);
      await expect(p.locator('.related-cards-section')).toBeVisible();
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      await p.locator('.quickbite-quiz .quiz-option').first().click();
      await expect(p.locator('.quickbite-quiz .quiz-feedback')).toBeVisible();
      await p.locator('.quickbite-cta-secondary').click();
      await expect(p.locator('.deck-seg-bar')).toBeVisible();
      await expect(p.locator('.deck-quick-nudge')).toBeVisible();
      await p.locator('.deck-map-toggle').click();
      await p.locator('.deck-drawer-item').last().click();
      await expect(p.locator('.deck-summary-card')).toBeVisible();
      await expect(p.locator('.related-cards-section')).toBeVisible();
      record({ flow: 'quick-bite-mode-and-related-cards', passed: true });
    } finally {
      await context.close();
    }
  }
  {
    // 17. 오프라인 /quiz 동작 + JSON 학습 기록 백업/복원
    const { context, page: p } = await page(390);
    try {
      await home(p);
      await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await p.goto(base + '/quiz');
      await expect(p.locator('.quiz-lobby')).toBeVisible();
      await context.setOffline(true);
      await p.goto(base + '/quiz');
      await expect(p.locator('.quiz-lobby')).toBeVisible();
      await p.getByRole('button', { name: '오늘의 10문제 시작 →', exact: true }).click();
      await expect(p.locator('.quiz-runner')).toBeVisible();
      await context.setOffline(false);

      await home(p);
      await expect(p.locator('.backup-control')).toBeVisible();
      const sampleBackup = JSON.stringify({
        version: 1,
        exportedAt: '2026-12-15T12:00:00Z',
        entries: { 'jobStudy::activeTrack': 'logistics-senior' },
      });
      await p.locator('.backup-control input[type="file"]').setInputFiles({
        name: 'backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from(sampleBackup, 'utf8'),
      });
      await expect(p.locator('.backup-status')).toContainText('복원했어요');
      assert.equal(await p.evaluate(() => localStorage.getItem('jobStudy::activeTrack')), 'logistics-senior');
      await expect(p.locator('.track-active-card')).toContainText('커머스·물류 시니어 14강');
      record({ flow: 'offline-quiz-and-backup', passed: true });
    } finally {
      await context.close();
    }
  }
  await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally { await browser.close(); }
