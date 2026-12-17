// content.js + background.js E2E: 실제 확장 프로그램이 가짜 x.com 페이지에서 동작하는지 검사
'use strict';

const { test, expect, mockXPage, readFixture, setStorage, getLists, getStorage, openPopup, findXTabId, sendToTab } = require('./helpers');

const MEMBERS_URL = 'https://x.com/i/lists/123/members';

test.describe('리스트 멤버 자동 수집', () => {
  test('멤버 화면의 멤버만 저장하고, 목록 아래 추천 블록과 사이드바 추천 계정은 제외', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);

    await expect.poll(async () => {
      const lists = await getLists(serviceWorker);
      const entry = Object.values(lists).find(l => l.listId === '123');
      return entry ? entry.members : null;
    }).toEqual(['@alice', '@bob', '@dave_dev']);
  });

  test('새 멤버를 저장하면 아이콘에 ✔ 를 띄우고 3초 뒤 지움 (서비스 워커가 먼저 멈출 때를 대비한 30초 알람도 예약)', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);

    const badgeText = () => serviceWorker.evaluate(() => chrome.action.getBadgeText({}));
    await expect.poll(badgeText).toBe('✔');
    const alarm = await serviceWorker.evaluate(() => chrome.alarms.get('banmo_tag-clear-saved-badge'));
    expect(alarm, '예비 알람이 예약되어야 함').toBeTruthy();
    expect(alarm.scheduledTime - Date.now()).toBeGreaterThan(20 * 1000);
    await expect.poll(badgeText, { timeout: 6000 }).toBe('');
  });

  test('리스트 메인 화면에서 읽은 이름을 멤버 화면에서 사용 (임시 이름 "리스트 (ID)" 아님)', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main.html');
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members.html');
    const page = await context.newPage();

    await page.goto('https://x.com/i/lists/123');
    // 메인 화면은 자동 수집 대상이 아니지만, 이름은 세션 캐시에 저장되어야 함
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ag_list_name_123'))).toBe('Core Members');
    expect(await getLists(serviceWorker)).toEqual({});

    await page.goto(MEMBERS_URL);
    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['Core Members']);
    expect((await getLists(serviceWorker))['Core Members'].listId).toBe('123');
  });

  test('X 에서 리스트 이름이 바뀌면 저장된 이름도 따라 바뀌고(색·표시 방식 유지), 팝업에서 직접 지은 이름은 그대로 둠', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main.html');
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members.html');
    await setStorage(serviceWorker, {
      lists: { '옛 이름': { color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice'] } }
    });
    const membersOf = async name => ((await getLists(serviceWorker))[name] || {}).members || null;
    const page = await context.newPage();

    // 이름을 읽지 못한 화면(임시 이름 "리스트 (123)")에서는 멤버만 더하고 저장된 이름은 그대로
    await page.goto(MEMBERS_URL);
    await expect.poll(() => membersOf('옛 이름')).toEqual(['@alice', '@bob', '@dave_dev']);
    expect(Object.keys(await getLists(serviceWorker))).toEqual(['옛 이름']);

    // 리스트 메인 화면에서 실제 이름("Core Members")을 읽은 뒤 멤버 화면에 가면 그 이름으로 바뀜
    await page.goto('https://x.com/i/lists/123');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ag_list_name_123'))).toBe('Core Members');
    await page.goto(MEMBERS_URL);
    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['Core Members']);
    expect((await getLists(serviceWorker))['Core Members']).toEqual({
      color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice', '@bob', '@dave_dev']
    });

    // 팝업에서 직접 지은 이름(customName)은 다시 수집해도 X 이름으로 바뀌지 않고, 멤버만 더해짐
    await setStorage(serviceWorker, {
      lists: { '내가 지은 이름': { color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice'], customName: true } }
    });
    await page.reload();
    await expect.poll(() => membersOf('내가 지은 이름')).toEqual(['@alice', '@bob', '@dave_dev']);
    expect(Object.keys(await getLists(serviceWorker))).toEqual(['내가 지은 이름']);
  });

  test('멤버 화면 주소로 바로 들어가 홈 타임라인 위에 멤버 창이 떠도, 배경 제목("내 홈 타임라인")을 이름으로 쓰지 않음', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123/members', 'synthetic/members-modal-over-home.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);

    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['리스트 (123)']);
    const entry = (await getLists(serviceWorker))['리스트 (123)'];
    expect(entry.listId).toBe('123');
    expect(entry.members).toEqual(['@alice', '@bob']);
  });

  test('리스트 화면에서 [멤버]를 눌러 연 멤버 창이면, 리스트 화면을 먼저 읽지 못했어도 배경의 리스트 이름을 씀 (임시 이름 아님)', async ({ context, serviceWorker }) => {
    // 배경이 그 리스트 화면인 멤버 창 (본문 제목 + 이 리스트의 멤버 · 팔로워 링크). 세션 캐시는 비어 있음
    await mockXPage(context, '/i/lists/123/members', 'synthetic/members-modal-over-list.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);

    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['Core Members']);
    expect((await getLists(serviceWorker))['Core Members']).toMatchObject({ listId: '123', members: ['@alice', '@bob'] });
    expect(await page.evaluate(() => sessionStorage.getItem('ag_list_name_123'))).toBe('Core Members');
  });

  test('멤버 화면에서 임시 이름("리스트 (ID)")으로 저장된 리스트는, 리스트 화면을 열기만 해도 실제 이름으로 바뀜 (색·표시 방식 유지, 직접 지은 이름은 그대로)', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123/members', 'synthetic/members-modal-over-home.html');
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main.html');
    const page = await context.newPage();

    // 1. 멤버 화면 주소로 바로 들어가면 이름이 화면에 없어 임시 이름으로 저장
    await page.goto(MEMBERS_URL);
    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['리스트 (123)']);
    await setStorage(serviceWorker, {
      lists: { '리스트 (123)': { color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice', '@bob'] } }
    });

    // 2. 리스트 화면(첫 화면)만 열어도 이름이 바뀜 — 멤버 화면을 다시 보지 않아도
    await page.goto('https://x.com/i/lists/123');
    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['Core Members']);
    expect((await getLists(serviceWorker))['Core Members']).toEqual({
      color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice', '@bob']
    });

    // 3. 팝업에서 직접 지은 이름은 리스트 화면을 열어도 그대로
    await setStorage(serviceWorker, {
      lists: { '내가 지은 이름': { color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice'], customName: true } }
    });
    await page.reload();
    await page.waitForTimeout(1500);
    expect(Object.keys(await getLists(serviceWorker))).toEqual(['내가 지은 이름']);
  });

  test('리스트 화면을 불러오는 동안의 탭 제목 "@undefined/undefined / X" 로는 이름을 바꾸지 않고, 이름이 채워지면 그 이름으로', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main-loading.html');
    await setStorage(serviceWorker, {
      lists: { '리스트 (123)': { color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice'] } }
    });
    const page = await context.newPage();
    await page.goto('https://x.com/i/lists/123');

    // 불러오는 동안 저장된 이름을 자주 확인: "undefined" 로 한 번이라도 바뀌면 실패
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      Object.keys(await getLists(serviceWorker)).forEach(name => seen.add(name));
      if (seen.has('Core Members')) break;
      await page.waitForTimeout(80);
    }
    expect([...seen].filter(name => name !== '리스트 (123)' && name !== 'Core Members')).toEqual([]);
    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['Core Members']);
    expect(await page.evaluate(() => sessionStorage.getItem('ag_list_name_123'))).toBe('Core Members');
  });

  test('리스트 메인 화면에서 읽은 이름이 있으면, 홈 타임라인 위의 멤버 창에서도 그 이름을 사용', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main.html');
    await mockXPage(context, '/i/lists/123/members', 'synthetic/members-modal-over-home.html');
    const page = await context.newPage();

    await page.goto('https://x.com/i/lists/123');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ag_list_name_123'))).toBe('Core Members');

    await page.goto(MEMBERS_URL);
    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['Core Members']);
    expect((await getLists(serviceWorker))['Core Members'].members).toEqual(['@alice', '@bob']);
  });
});

test.describe('타임라인 배지', () => {
  const LISTS = {
    '친구': { color: '#ff0000', mode: 'highlight', members: ['@alice'] },
    '동료': { color: '#00aa00', mode: 'normal', members: ['@bob'] }
  };

  async function openTimeline(context, serviceWorker, lists = LISTS) {
    await setStorage(serviceWorker, { lists });
    await mockXPage(context, '/home', 'synthetic/home-timeline.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveText('친구');
    return page;
  }

  test('리스트 멤버 트윗에 배지, 강조 모드는 왼쪽 테두리, 리스트에 없는 사람은 배지 없음', async ({ context, serviceWorker }) => {
    const page = await openTimeline(context, serviceWorker);
    const alice = page.locator('[data-fixture-id="t-alice"]');
    await expect(alice).toHaveCSS('border-left-width', '4px');
    await expect(alice).toHaveCSS('border-left-color', 'rgb(255, 0, 0)');
    await expect(page.locator('[data-fixture-id="t-bob"] .ag-list-badge')).toHaveText('동료');
    await expect(page.locator('[data-fixture-id="t-dave"] .ag-list-badge')).toHaveCount(0);
  });

  test('이름에 링크가 없는 인용 트윗 작성자에게도 미니 배지', async ({ context, serviceWorker }) => {
    const page = await openTimeline(context, serviceWorker);
    const mini = page.locator('[data-fixture-id="quote-card"] .ag-list-badge.mini-badge');
    await expect(mini).toHaveText('친구');
    // 인용 트윗을 쓴 사람(carol)은 리스트에 없으므로 본문 배지·테두리 없음
    const carol = page.locator('[data-fixture-id="t-carol-quote"]');
    await expect(carol.locator('.ag-list-badge:not(.mini-badge)')).toHaveCount(0);
    await expect(carol).toHaveCSS('border-left-width', '0px');
  });

  test('배지가 보일 배지 수(기본 3개)를 넘으면 앞 3개만 보이고 나머지는 "+N" (툴팁에 모든 리스트 이름), 긴 이름은 말줄임 + 전체 이름 툴팁', async ({ context, serviceWorker }) => {
    const longName = 'AI 연구자 모음 (국내·해외 연구소와 대학)';
    await setStorage(serviceWorker, {
      lists: {
        'A 친구': { color: '#c8174d', mode: 'normal', members: ['@alice'] },
        [longName]: { color: '#7a3fd1', mode: 'normal', members: ['@alice'] },
        'C 뉴스': { color: '#0b74c4', mode: 'normal', members: ['@alice'] },
        'D 동료': { color: '#0f7b3e', mode: 'normal', members: ['@alice', '@bob'] },
        'E 게임': { color: '#b45309', mode: 'normal', members: ['@alice'] }
      }
    });
    await mockXPage(context, '/home', 'synthetic/home-timeline.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');

    const alice = page.locator('[data-fixture-id="t-alice"]');
    await expect(alice.locator('.ag-list-badge')).toHaveText(['A 친구', longName, 'C 뉴스']);
    const more = alice.locator('.ag-badge-more');
    await expect(more).toHaveText('+2');
    await expect(more).toHaveAttribute('title', `banmo tag 리스트 5개: A 친구, ${longName}, C 뉴스, D 동료, E 게임`);

    const long = alice.locator('.ag-list-badge').nth(1);
    await expect(long).toHaveAttribute('title', longName);
    await expect(long).toHaveCSS('text-overflow', 'ellipsis');
    expect(await long.evaluate(el => el.scrollWidth > el.clientWidth), '긴 이름은 잘려서 보여야 함').toBe(true);

    // 3개 이하면 묶지 않음 (bob 은 1개)
    await expect(page.locator('[data-fixture-id="t-bob"] .ag-list-badge')).toHaveText(['D 동료']);
    await expect(page.locator('[data-fixture-id="t-bob"] .ag-badge-more')).toHaveCount(0);
  });

  test('팝업 [설정]에서 언어를 English 로 바꾸면 "+N" 툴팁이 새로고침 없이 영어로 (리스트 이름은 그대로)', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: {
        '가': { color: '#c8174d', mode: 'normal', members: ['@alice'] },
        '나': { color: '#7a3fd1', mode: 'normal', members: ['@alice'] },
        '다': { color: '#0b74c4', mode: 'normal', members: ['@alice'] },
        '라': { color: '#0f7b3e', mode: 'normal', members: ['@alice'] }
      }
    });
    await mockXPage(context, '/home', 'synthetic/home-timeline.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');

    const alice = page.locator('[data-fixture-id="t-alice"]');
    const more = alice.locator('.ag-badge-more');
    await expect(more).toHaveAttribute('title', 'banmo tag 리스트 4개: 가, 나, 다, 라');

    await setStorage(serviceWorker, { uiSettings: { theme: 'system', listSort: 'name', language: 'en' } });
    await expect(more).toHaveAttribute('title', 'banmo tag lists (4): 가, 나, 다, 라');
    await expect(more).toHaveAttribute('aria-label', 'banmo tag lists (4): 가, 나, 다, 라');
    await expect(alice.locator('.ag-list-badge')).toHaveText(['가', '나', '다']);

    // 테마·정렬만 바뀌면 다시 그리지 않음 (같은 노드가 남아 있음)
    await more.evaluate((el) => { el.dataset.marker = 'kept'; });
    await setStorage(serviceWorker, { uiSettings: { theme: 'dark', listSort: 'name', language: 'en' } });
    await page.waitForTimeout(400);
    await expect(more).toHaveAttribute('data-marker', 'kept');

    await setStorage(serviceWorker, { uiSettings: { theme: 'dark', listSort: 'name', language: 'ko' } });
    await expect(alice.locator('.ag-badge-more')).toHaveAttribute('title', 'banmo tag 리스트 4개: 가, 나, 다, 라');
  });

  test('확장 프로그램 아이콘에 마우스를 올리면 보이는 이름도 언어를 따름', async ({ serviceWorker }) => {
    const title = () => serviceWorker.evaluate(() => chrome.action.getTitle({}));
    await expect.poll(title).toBe('banmo tag 설정');
    await setStorage(serviceWorker, { uiSettings: { theme: 'system', listSort: 'name', language: 'en' } });
    await expect.poll(title).toBe('banmo tag settings');
    await serviceWorker.evaluate(() => chrome.storage.local.remove('uiSettings'));
    await expect.poll(title).toBe('banmo tag 설정');
  });

  test('배지 순서(priority)대로 붙고, 넘치면 순서가 뒤인 리스트가 "+N", 강조 색은 순서가 앞인 리스트', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: {
        '가': { color: '#c8174d', mode: 'highlight', members: ['@alice'], priority: 3 },
        '나': { color: '#0b74c4', mode: 'highlight', members: ['@alice'], priority: 1 },
        '다': { color: '#0f7b3e', mode: 'normal', members: ['@alice'], priority: 2 },
        '라': { color: '#7a3fd1', mode: 'normal', members: ['@alice'] }
      }
    });
    await mockXPage(context, '/home', 'synthetic/home-timeline.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');

    const alice = page.locator('[data-fixture-id="t-alice"]');
    await expect(alice.locator('.ag-list-badge')).toHaveText(['나', '다', '가']);
    await expect(alice.locator('.ag-badge-more')).toHaveText('+1');
    await expect(alice).toHaveCSS('border-left-color', 'rgb(11, 116, 196)'); // '나'(#0b74c4) 가 강조 리스트 중 가장 앞

    // 팝업에서 순서를 바꾸면(저장) 바로 다시 그림
    await setStorage(serviceWorker, {
      lists: {
        '가': { color: '#c8174d', mode: 'highlight', members: ['@alice'], priority: 1 },
        '나': { color: '#0b74c4', mode: 'highlight', members: ['@alice'], priority: 2 },
        '다': { color: '#0f7b3e', mode: 'normal', members: ['@alice'], priority: 3 },
        '라': { color: '#7a3fd1', mode: 'normal', members: ['@alice'] }
      }
    });
    await expect(alice.locator('.ag-list-badge')).toHaveText(['가', '나', '다']);
    await expect(alice).toHaveCSS('border-left-color', 'rgb(200, 23, 77)');
  });

  test('표시 설정: 보일 배지 수 · 말줄임 끄기 · 각진 모양 · 인용 트윗 배지 끄기 · 흐리게 정도가 바로 반영', async ({ context, serviceWorker }) => {
    const longName = 'AI 연구자 모음 (국내·해외 연구소와 대학)';
    await setStorage(serviceWorker, {
      lists: {
        'A 친구': { color: '#c8174d', mode: 'normal', members: ['@alice'] },
        [longName]: { color: '#7a3fd1', mode: 'normal', members: ['@alice'] },
        'C 흐림': { color: '#0b74c4', mode: 'dim', members: ['@bob'] }
      }
    });
    await mockXPage(context, '/home', 'synthetic/home-timeline.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');

    const alice = page.locator('[data-fixture-id="t-alice"]');
    const bob = page.locator('[data-fixture-id="t-bob"]');
    const quote = page.locator('[data-fixture-id="quote-card"]');
    await expect(alice.locator('.ag-list-badge')).toHaveText(['A 친구', longName]);
    await expect(quote.locator('.ag-list-badge.mini-badge')).toHaveCount(2);
    await expect(bob.locator('[data-testid="tweetText"]')).toHaveCSS('opacity', '0.45');
    const long = alice.locator('.ag-list-badge').nth(1);
    expect(await long.evaluate(el => el.scrollWidth > el.clientWidth), '기본은 긴 이름을 말줄임').toBe(true);
    await expect(long).toHaveCSS('border-top-left-radius', '12px');

    await setStorage(serviceWorker, {
      displaySettings: { maxBadges: 1, ellipsis: false, nameWidth: 10, badgeShape: 'square', quoteBadges: false, dimLevel: 'strong' }
    });
    await expect(alice.locator('.ag-list-badge')).toHaveText(['A 친구']);
    await expect(alice.locator('.ag-badge-more')).toHaveText('+1');
    await expect(quote.locator('.ag-badges-wrapper')).toHaveCount(0);
    await expect(bob.locator('[data-testid="tweetText"]')).toHaveCSS('opacity', '0.25');
    await expect(alice.locator('.ag-list-badge')).toHaveCSS('border-top-left-radius', '4px');
    await expect(alice.locator('.ag-badge-more')).toHaveCSS('border-top-left-radius', '4px');

    // 모두 보이기 + 말줄임 끄기: 긴 이름이 잘리지 않음
    await setStorage(serviceWorker, { displaySettings: { maxBadges: 0, ellipsis: false } });
    await expect(alice.locator('.ag-list-badge')).toHaveText(['A 친구', longName]);
    await expect(alice.locator('.ag-badge-more')).toHaveCount(0);
    expect(await alice.locator('.ag-list-badge').nth(1).evaluate(el => el.scrollWidth <= el.clientWidth), '말줄임을 끄면 전체 이름').toBe(true);
    await expect(quote.locator('.ag-list-badge.mini-badge')).toHaveCount(2);
  });

  test('흐리게 모드는 본문만 흐리게 하고 이름·배지는 또렷하게', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: { '뉴스': { color: '#0b74c4', mode: 'dim', members: ['@bob'] } } });
    await mockXPage(context, '/home', 'synthetic/home-timeline.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');

    const bob = page.locator('[data-fixture-id="t-bob"]');
    await expect(bob.locator('.ag-list-badge')).toHaveText('뉴스');
    await expect(bob).toHaveAttribute('data-ag-dim', 'body');
    await expect(bob).toHaveCSS('opacity', '1');
    await expect(bob.locator('[data-testid="tweetText"]')).toHaveCSS('opacity', '0.45');
    await expect(bob.locator('[data-testid="User-Name"]')).toHaveCSS('opacity', '1');
    await expect(bob.locator('.ag-list-badge')).toHaveCSS('opacity', '1');

    // 모드를 바꾸면 흐리게 표시가 지워짐
    await setStorage(serviceWorker, { lists: { '뉴스': { color: '#0b74c4', mode: 'normal', members: ['@bob'] } } });
    await expect(bob).not.toHaveAttribute('data-ag-dim', /.+/);
    await expect(bob.locator('[data-testid="tweetText"]')).toHaveCSS('opacity', '1');
  });

  test('리스트가 바뀌면 바뀐 사람의 트윗만 다시 그림 (다른 트윗의 배지는 그대로)', async ({ context, serviceWorker }) => {
    const page = await openTimeline(context, serviceWorker);
    // alice 배지에 표시를 남겨 두고, bob 의 리스트만 바꿈
    await page.locator('[data-fixture-id="t-alice"] .ag-list-badge').evaluate(el => { el.dataset.marker = 'keep'; });
    await page.locator('[data-fixture-id="quote-card"] .ag-list-badge').evaluate(el => { el.dataset.marker = 'keep'; });

    await setStorage(serviceWorker, {
      lists: { ...LISTS, '동료': { color: '#0000ff', mode: 'normal', members: ['@bob'] } }
    });
    await expect(page.locator('[data-fixture-id="t-bob"] .ag-list-badge')).toHaveCSS('background-color', 'rgb(0, 0, 255)');
    // 영향 없는 alice 트윗과 인용 카드의 배지는 다시 만들어지지 않음 (표시가 남아 있음)
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveAttribute('data-marker', 'keep');
    await expect(page.locator('[data-fixture-id="quote-card"] .ag-list-badge')).toHaveAttribute('data-marker', 'keep');

    // alice 를 리스트에서 빼면 alice 의 배지·테두리와 인용 카드의 미니 배지가 사라짐
    await setStorage(serviceWorker, {
      lists: { '친구': { color: '#ff0000', mode: 'highlight', members: [] }, '동료': { color: '#0000ff', mode: 'normal', members: ['@bob'] } }
    });
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveCount(0);
    await expect(page.locator('[data-fixture-id="t-alice"]')).toHaveCSS('border-left-width', '0px');
    await expect(page.locator('[data-fixture-id="quote-card"] .ag-list-badge')).toHaveCount(0);
    await expect(page.locator('[data-fixture-id="t-bob"] .ag-list-badge')).toHaveText('동료');
  });

  test('리스트별 글자 스타일이 그 리스트 배지에만 적용되고, 인용 미니 배지는 2px 작게', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { badgeSettings: { textColor: '#ffffff', fontSize: 11, fontFamily: 'system' } });
    const page = await openTimeline(context, serviceWorker, {
      '친구': { color: '#ff0000', mode: 'normal', members: ['@alice'], style: { fontSize: 16, textColor: '#000000', fontFamily: 'monospace' } },
      '동료': { color: '#00aa00', mode: 'normal', members: ['@bob'] }
    });
    const aliceBadge = page.locator('[data-fixture-id="t-alice"] .ag-list-badge');
    await expect(aliceBadge).toHaveCSS('font-size', '16px');
    await expect(aliceBadge).toHaveCSS('color', 'rgb(0, 0, 0)');
    await expect(aliceBadge).toHaveCSS('font-family', 'monospace');
    await expect(page.locator('[data-fixture-id="quote-card"] .ag-list-badge.mini-badge')).toHaveCSS('font-size', '14px');

    // 스타일이 없는 리스트는 공통 설정
    const bobBadge = page.locator('[data-fixture-id="t-bob"] .ag-list-badge');
    await expect(bobBadge).toHaveCSS('font-size', '11px');
    await expect(bobBadge).toHaveCSS('color', 'rgb(255, 255, 255)');
  });

  test('한 리스트의 글자 스타일을 바꾸면 그 리스트 멤버의 트윗만 다시 그림', async ({ context, serviceWorker }) => {
    const page = await openTimeline(context, serviceWorker);
    await page.locator('[data-fixture-id="t-bob"] .ag-list-badge').evaluate(el => { el.dataset.marker = 'keep'; });

    await setStorage(serviceWorker, {
      lists: { ...LISTS, '친구': { ...LISTS['친구'], style: { fontSize: 18 } } }
    });
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveCSS('font-size', '18px');
    await expect(page.locator('[data-fixture-id="t-bob"] .ag-list-badge')).toHaveAttribute('data-marker', 'keep');
  });

  test('X 가 트윗 DOM 을 다른 작성자 트윗에 재사용하면 이전 배지를 지우고 새 작성자 기준으로 다시 그림', async ({ context, serviceWorker }) => {
    const page = await openTimeline(context, serviceWorker);
    // alice 트윗의 작성자 영역을 bob 의 것으로 바꿔치기 (가상 스크롤 재사용 흉내)
    await page.evaluate(() => {
      const article = document.querySelector('[data-fixture-id="t-alice"]');
      const bobName = document.querySelector('[data-fixture-id="t-bob"] [data-testid="User-Name"]').cloneNode(true);
      bobName.querySelectorAll('.ag-badges-wrapper').forEach(w => w.remove());
      article.querySelector('[data-testid="User-Name"]').replaceWith(bobName);
    });
    const reused = page.locator('[data-fixture-id="t-alice"]');
    await expect(reused.locator('.ag-list-badge')).toHaveText('동료');
    await expect(reused).toHaveCSS('border-left-width', '0px');
  });

  // 팝업은 content script 가 응답하지 않으면 manifest 에 적힌 파일을 그 탭에 다시 넣음 (popup/sync.js injectContentScript).
  // 이미 들어 있는 탭에 또 넣어도 배지가 두 번 붙거나 동작이 멈추면 안 됨 (content.js 의 __agContentLoaded 확인).
  // 최상위 const/let 의 "이미 선언됨" 오류는 executeScript 결과로 돌아오지 않아 여기서는 잡지 못함
  // → 정적 검사(scripts/validate.js "content script 최상위 선언")가 확인
  test('content script 파일을 같은 탭에 다시 넣어도 배지가 한 번만 붙고 계속 동작', async ({ context, serviceWorker }) => {
    const page = await openTimeline(context, serviceWorker);
    const tabId = await findXTabId(serviceWorker);

    const results = await serviceWorker.evaluate(async (id) => {
      const [contentScript] = chrome.runtime.getManifest().content_scripts;
      const out = [];
      // 한 파일씩 넣어 어느 파일에서 오류가 났는지 알 수 있게
      for (const file of contentScript.js) {
        try {
          const [result] = await chrome.scripting.executeScript({ target: { tabId: id }, files: [file] });
          out.push(result && result.error ? `${file}: ${result.error.message || result.error}` : 'ok');
        } catch (error) {
          out.push(`${file}: ${error.message}`);
        }
      }
      return out;
    }, tabId);
    expect(results.filter(r => r !== 'ok')).toEqual([]);
    expect(results.length).toBeGreaterThan(1);

    // 배지가 두 번 붙지 않고, 저장 데이터가 바뀌면 여전히 반영됨
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveCount(1);
    await setStorage(serviceWorker, { lists: { ...LISTS, '친구': { ...LISTS['친구'], members: [] } } });
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveCount(0);
    await expect(page.locator('[data-fixture-id="t-bob"] .ag-list-badge')).toHaveCount(1);
  });
});

// 가상 스크롤 흉내: 멤버 목록에 그려진 줄을 handles 로 바꿈.
// firstIndex: 첫 줄이 목록의 몇 번째 줄인지, total: 불러온 목록의 전체 줄 수, loading: 맨 아래에 "더 불러오는 중" 줄을 둘지
async function showMemberRows(page, handles, { firstIndex, total, loading = false }) {
  await page.evaluate(([list, first, count, isLoading]) => {
    const ROW = 72;
    const wrapper = document.getElementById('member-rows');
    const template = wrapper.querySelector('[data-testid="cellInnerDiv"]').cloneNode(true);
    wrapper.replaceChildren();
    wrapper.style.minHeight = (count * ROW) + 'px';
    const place = (row, index) => {
      row.style.transform = `translateY(${index * ROW}px)`;
      wrapper.appendChild(row);
    };
    list.forEach((handle, i) => {
      const row = template.cloneNode(true);
      row.querySelectorAll('a').forEach(a => a.setAttribute('href', '/' + handle));
      row.querySelectorAll('span').forEach((s) => {
        s.textContent = s.textContent.startsWith('@') ? '@' + handle : handle;
      });
      place(row, first + i);
    });
    if (isLoading) {
      const row = document.createElement('div');
      row.setAttribute('data-testid', 'cellInnerDiv');
      row.style.cssText = 'position: absolute; width: 100%;';
      const spinner = document.createElement('div');
      spinner.setAttribute('role', 'progressbar');
      row.appendChild(spinner);
      place(row, first + list.length);
    }
  }, [handles, firstIndex, total, loading]);
}

test.describe('X 리스트에서 뺀 멤버 자동 정리', () => {
  const membersOf = async sw => ((await getLists(sw))['Core Members'] || {}).members || [];
  // 자동 정리는 목록 끝에 닿은 상태가 2.5초 유지된 뒤에 하므로, "지우지 않음"은 그보다 길게 기다린 뒤 확인
  const WAIT_PAST_SETTLE_MS = 3800;

  test('멤버 목록 전체가 보이면 뺀 멤버를 지움 (색·표시 방식과 직접 추가한 멤버는 유지)', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: {
        'Core Members': {
          color: '#123456', mode: 'dim', listId: '123',
          members: ['@alice', '@bob', '@dave_dev', '@gone_user', '@my_pick'], manualMembers: ['@my_pick']
        }
      }
    });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);

    await expect.poll(() => membersOf(serviceWorker), { timeout: 10000 }).toEqual(['@alice', '@bob', '@dave_dev', '@my_pick']);
    const entry = (await getLists(serviceWorker))['Core Members'];
    expect(entry.color).toBe('#123456');
    expect(entry.mode).toBe('dim');
    expect(entry.manualMembers).toEqual(['@my_pick']);
    await expect.poll(() => serviceWorker.evaluate(() => chrome.action.getBadgeText({}))).toBe('✔');
  });

  test('저장된 멤버의 절반 넘게 지워질 상황이면 자동으로는 지우지 않음', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'dim', listId: '123', members: ['@alice', '@gone1', '@gone2', '@gone3', '@gone4', '@gone5'] } }
    });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);
    await expect.poll(() => membersOf(serviceWorker)).toContain('@dave_dev');

    await page.waitForTimeout(WAIT_PAST_SETTLE_MS);
    expect(await membersOf(serviceWorker)).toEqual(['@alice', '@gone1', '@gone2', '@gone3', '@gone4', '@gone5', '@bob', '@dave_dev']);
  });

  test('가상 스크롤: 불러오는 중에는 지우지 않고, 맨 위부터 끝까지 이어서 본 뒤에 지움', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'dim', listId: '123', members: ['@alice', '@bob', '@dave_dev', '@erin', '@frank', '@gone_user'] } }
    });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members-loading.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);

    // 처음 화면: alice, bob, dave_dev + "더 불러오는 중" → 끝이 아니므로 그대로
    await page.waitForTimeout(WAIT_PAST_SETTLE_MS);
    expect(await membersOf(serviceWorker)).toContain('@gone_user');

    // 스크롤: 위쪽 줄이 사라지고 다음 멤버가 나타남 (dave_dev 가 겹침), 목록의 끝
    await showMemberRows(page, ['dave_dev', 'erin', 'frank'], { firstIndex: 2, total: 5 });
    await expect.poll(() => membersOf(serviceWorker), { timeout: 10000 }).toEqual(['@alice', '@bob', '@dave_dev', '@erin', '@frank']);
  });

  test('가상 스크롤: 새 줄 없이 "더 불러오는 중" 줄만 사라져도 끝을 다시 확인해 지움', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'dim', listId: '123', members: ['@alice', '@bob', '@dave_dev', '@gone_user'] } }
    });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members-loading.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);
    await page.waitForTimeout(WAIT_PAST_SETTLE_MS);
    expect(await membersOf(serviceWorker)).toContain('@gone_user');

    // 마지막 쪽이었음: 불러오는 표시 줄이 사라질 뿐 새 줄은 추가되지 않음 (실제 X 의 목록 끝)
    await page.evaluate(() => {
      const wrapper = document.getElementById('member-rows');
      wrapper.querySelector('[role="progressbar"]').closest('[data-testid="cellInnerDiv"]').remove();
      wrapper.style.minHeight = '216px';
    });
    await expect.poll(() => membersOf(serviceWorker), { timeout: 10000 }).toEqual(['@alice', '@bob', '@dave_dev']);
  });

  test('가상 스크롤: 화면 구조 변화 없이 끝 상태가 되어도, 스크롤이 멈춘 뒤 다시 확인해 지움', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'dim', listId: '123', members: ['@alice', '@bob', '@dave_dev', '@gone_user'] } }
    });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members-loading.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);
    await page.waitForTimeout(WAIT_PAST_SETTLE_MS);
    expect(await membersOf(serviceWorker)).toContain('@gone_user');

    // 줄이 추가되거나 사라지지 않고 속성만 바뀜 (MutationObserver 가 보지 않는 변화) → 스크롤 이벤트로 다시 확인
    await page.evaluate(() => {
      const wrapper = document.getElementById('member-rows');
      wrapper.querySelector('[role="progressbar"]').removeAttribute('role');
      wrapper.style.minHeight = '216px';
      wrapper.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(() => membersOf(serviceWorker), { timeout: 10000 }).toEqual(['@alice', '@bob', '@dave_dev']);
  });

  test('가상 스크롤: 중간을 건너뛰어 끝에 닿으면 지우지 않음 (그 사이 멤버를 못 봤을 수 있음)', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'dim', listId: '123', members: ['@alice', '@bob', '@dave_dev', '@erin', '@frank', '@gina', '@gone_user'] } }
    });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members-loading.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);
    await page.waitForTimeout(800);

    // alice, bob, dave_dev 다음에 erin 을 건너뛰고 frank, gina(끝)만 보임
    await showMemberRows(page, ['frank', 'gina'], { firstIndex: 4, total: 6 });
    await page.waitForTimeout(WAIT_PAST_SETTLE_MS);
    expect(await membersOf(serviceWorker)).toEqual(['@alice', '@bob', '@dave_dev', '@erin', '@frank', '@gina', '@gone_user']);
  });
});

test.describe('팝업 [뺀 멤버 정리] 요청 (목록 끝을 확인하지 못한 화면에서 직접 정리)', () => {
  test('이번 방문에서 본 멤버(스크롤로 사라진 멤버 포함)로 교체하고, 한 번도 안 보인 멤버만 삭제', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'dim', listId: '123', members: ['@alice', '@bob', '@gone_user'] } }
    });
    // "더 불러오는 중" 상태의 화면: 자동 정리는 하지 않음
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members-loading.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);
    // 자동 수집이 dave_dev 를 추가할 때까지 대기
    await expect.poll(async () => (await getLists(serviceWorker))['Core Members'].members).toContain('@dave_dev');

    // 가상 스크롤 흉내: alice 셀이 DOM 에서 사라지고 새 멤버 carol_new 가 나타남
    await page.evaluate(() => {
      const aliceCell = document.querySelector('#member-list a[href="/alice"]').closest('[data-testid="cellInnerDiv"]');
      const list = aliceCell.parentElement;
      const carol = aliceCell.cloneNode(true);
      carol.querySelectorAll('a').forEach(a => a.setAttribute('href', '/carol_new'));
      carol.querySelectorAll('span').forEach(s => {
        s.textContent = s.textContent.startsWith('@') ? '@carol_new' : 'Carol New';
      });
      aliceCell.remove();
      list.insertBefore(carol, list.firstChild);
    });
    await expect.poll(async () => (await getLists(serviceWorker))['Core Members'].members).toContain('@carol_new');

    const tabId = await findXTabId(serviceWorker);
    const preview = await sendToTab(serviceWorker, tabId, { action: 'replacePreview' });
    expect(preview.success).toBe(true);
    expect(preview.listName).toBe('Core Members');
    expect(preview.seenCount).toBe(4); // alice(스크롤로 사라짐), bob, dave_dev, carol_new
    expect(preview.removed).toEqual(['@gone_user']);

    const saved = await sendToTab(serviceWorker, tabId, { action: 'replaceNow' });
    expect(saved.success).toBe(true);
    expect(saved.removedCount).toBe(1);

    const lists = await getLists(serviceWorker);
    expect(lists['Core Members'].members.sort()).toEqual(['@alice', '@bob', '@carol_new', '@dave_dev']);
    expect(lists['Core Members'].color).toBe('#123456');
    expect(lists['Core Members'].mode).toBe('dim');
  });

  test('멤버 화면이 아니면 교체하지 않음', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: { 'Core Members': { color: '#123456', mode: 'normal', listId: '123', members: ['@alice'] } } });
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main.html');
    const page = await context.newPage();
    await page.goto('https://x.com/i/lists/123');
    await page.waitForTimeout(800);

    const tabId = await findXTabId(serviceWorker);
    const preview = await sendToTab(serviceWorker, tabId, { action: 'replacePreview' });
    expect(preview.success).toBe(false);
    expect((await getLists(serviceWorker))['Core Members'].members).toEqual(['@alice']);
  });
});

test.describe('[끝까지 스캔] 자동 스크롤', () => {
  // synthetic/list-members-virtual.html: 멤버 45명(@member01~45), 15명씩 불러오는 가상 스크롤 화면
  const ALL_MEMBERS = Array.from({ length: 45 }, (_, i) => '@member' + String(i + 1).padStart(2, '0'));
  const statusOf = (sw, tabId) => sendToTab(sw, tabId, { action: 'autoScanStatus' });

  test('맨 위부터 끝까지 자동으로 스크롤하며 모든 멤버를 읽고, 끝난 뒤에도 뺀 멤버는 자동으로 지우지 않음 (팝업 확인을 기다림)', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'dim', listId: '123', members: ['@member01', '@member02', '@gone_user'] } }
    });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members-virtual.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);
    // 목록 중간에서 시작해도 맨 위로 돌아가서 읽음
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForTimeout(500);

    const tabId = await findXTabId(serviceWorker);
    const started = await sendToTab(serviceWorker, tabId, { action: 'autoScanStart' });
    expect(started.success).toBe(true);
    expect(started.state).toBe('running');

    await expect.poll(async () => (await statusOf(serviceWorker, tabId)).state, { timeout: 45000, intervals: [500] }).toBe('done');
    const status = await statusOf(serviceWorker, tabId);
    expect(status.seenCount).toBe(45);
    expect(status.listName).toBe('Core Members');

    const preview = await sendToTab(serviceWorker, tabId, { action: 'replacePreview' });
    expect(preview.success).toBe(true);
    expect(preview.seenCount).toBe(45);
    expect(preview.removed).toEqual(['@gone_user']);

    // 끝까지 본 상태가 자동 정리 대기 시간(2.5초)을 넘겨도 지우지 않음. 새 멤버 추가(자동 수집)는 그대로 됨
    await page.waitForTimeout(3800);
    const members = (await getLists(serviceWorker))['Core Members'].members;
    expect(members).toContain('@gone_user');
    expect(members).toContain('@member45');
    expect(members.filter(m => m !== '@gone_user').sort()).toEqual(ALL_MEMBERS);
  });

  test('사용자가 X 화면을 직접 스크롤하면 멈추고, 중지 요청으로도 멈춤', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members-virtual.html');
    const page = await context.newPage();
    await page.goto(MEMBERS_URL);
    await page.waitForTimeout(500);
    const tabId = await findXTabId(serviceWorker);

    expect((await sendToTab(serviceWorker, tabId, { action: 'autoScanStart' })).state).toBe('running');
    await page.waitForTimeout(1500);
    await page.mouse.move(300, 300);
    await page.mouse.wheel(0, 200);
    await expect.poll(async () => (await statusOf(serviceWorker, tabId)).state).toBe('stopped');
    // 안내는 문구 키 (팝업이 고른 언어로 바꿔 보여 줌: "X 화면을 직접 스크롤하거나 눌러서 …")
    expect((await statusOf(serviceWorker, tabId)).message).toBe('scan.userStopped');

    expect((await sendToTab(serviceWorker, tabId, { action: 'autoScanStart' })).state).toBe('running');
    const stopped = await sendToTab(serviceWorker, tabId, { action: 'autoScanStop' });
    expect(stopped.state).toBe('stopped');
    // 멈춘 뒤에는 더 스크롤하지 않음
    const y = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
  });

  test('멤버 화면이 아니면 시작하지 않음', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main.html');
    const page = await context.newPage();
    await page.goto('https://x.com/i/lists/123');
    await page.waitForTimeout(800);

    const tabId = await findXTabId(serviceWorker);
    const started = await sendToTab(serviceWorker, tabId, { action: 'autoScanStart' });
    expect(started.success).toBe(false);
    expect((await statusOf(serviceWorker, tabId)).state).toBe('idle');
  });
});

test.describe('X 화면 구조 변화 감지', () => {
  test('멤버 화면에 UserCell 이 없으면 경고를 기록하고, 정상 화면을 다시 보면 해제', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/999/members', 'synthetic/members-changed.html');
    await mockXPage(context, '/i/lists/123/members', 'synthetic/list-members.html');
    const page = await context.newPage();

    await page.goto('https://x.com/i/lists/999/members');
    await expect.poll(async () => {
      const h = (await getStorage(serviceWorker, ['structureHealth'])).structureHealth;
      return h && h.members && h.members.ok;
    }, { timeout: 12_000 }).toBe(false);
    // 구조를 못 알아봤으므로 저장된 리스트도 없어야 함
    expect(await getLists(serviceWorker)).toEqual({});

    await page.goto(MEMBERS_URL);
    await expect.poll(async () => {
      const h = (await getStorage(serviceWorker, ['structureHealth'])).structureHealth;
      return h && h.members && h.members.ok;
    }, { timeout: 12_000 }).toBe(true);
  });

  test('타임라인에 data-testid="tweet" 이 없으면 경고 기록', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/home', 'synthetic/timeline-changed.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');
    await expect.poll(async () => {
      const h = (await getStorage(serviceWorker, ['structureHealth'])).structureHealth;
      return h && h.timeline && h.timeline.ok;
    }, { timeout: 12_000 }).toBe(false);
  });

  test('정상 타임라인에서는 아무것도 기록하지 않음', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: { '친구': { color: '#ff0000', mode: 'normal', members: ['@alice'] } } });
    await mockXPage(context, '/home', 'synthetic/home-timeline.html');
    const page = await context.newPage();
    await page.goto('https://x.com/home');
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveText('친구');
    await page.waitForTimeout(3500);
    expect((await getStorage(serviceWorker, ['structureHealth'])).structureHealth).toBeUndefined();
  });
});

// X 는 계정마다 화면을 차례로 바꾸므로, 같은 사용자가 예전 화면과 새 화면을 오갈 수 있음 (계정 전환, X 가 되돌림)
test.describe('예전 X 화면과 새 X 화면을 오가며 사용', () => {
  test('어느 화면에서 저장했든 같은 리스트로 이어지고(이름 · 색 · 멤버 유지), 배지도 양쪽에서 똑같이 보임', async ({ context, serviceWorker }) => {
    const members = ['@alice', '@bob', '@dave_dev'];
    await setStorage(serviceWorker, { lists: { '리스트 (123)': { color: '#123456', mode: 'highlight', listId: '123', members: ['@alice'] } } });
    const expected = { 'Core Members': { color: '#123456', mode: 'highlight', listId: '123', members } };
    const page = await context.newPage();
    const visit = async (urlPath, fixture) => {
      await mockXPage(context, urlPath, `synthetic/${fixture}`);
      await page.goto(`https://x.com${urlPath}`);
    };

    // 예전 화면에서 이름과 멤버를 저장 → 새 화면 → 다시 예전 화면
    await visit('/i/lists/123', 'list-main.html');
    await expect.poll(async () => Object.keys(await getLists(serviceWorker))).toEqual(['Core Members']);
    await visit('/i/lists/123/members', 'list-members.html');
    await expect.poll(() => getLists(serviceWorker)).toEqual(expected);
    for (const prefix of ['new-', '']) {
      // 한 명은 저장되지 않았고 한 명은 X 에서 빠진 상태로 바꿔 두어, 이 화면에서 실제로 더하고 지우는지 봄
      const changed = { ...expected['Core Members'], members: ['@alice', '@bob', '@gone_user'] };
      await setStorage(serviceWorker, { lists: { 'Core Members': changed } });
      await visit('/i/lists/123', `${prefix}list-main.html`);
      await page.waitForTimeout(1000);
      expect(await getLists(serviceWorker), prefix || '예전 화면').toEqual({ 'Core Members': changed });
      await visit('/i/lists/123/members', `${prefix}list-members.html`);
      await expect.poll(() => getLists(serviceWorker), { message: prefix || '예전 화면' }).toEqual(expected);

      await visit('/home', `${prefix}home-timeline.html`);
      const alice = page.locator('[data-fixture-id="t-alice"]');
      await expect(alice.locator('.ag-list-badge')).toHaveText(['Core Members']);
      await expect(alice).toHaveCSS('border-left-width', '4px');
      await expect(page.locator('[data-fixture-id="quote-card"] .ag-list-badge')).toHaveClass(/mini-badge/);
    }
    expect((await getStorage(serviceWorker, ['structureHealth'])).structureHealth).toBeUndefined();
  });

  test('예전 화면: 리스트로 옮기는 동안 남아 있는 이전 화면의 제목을 리스트 이름으로 쓰지 않음 (첫 화면 · 멤버 창)', async ({ context, serviceWorker }) => {
    const list = { color: '#123456', mode: 'normal', listId: '999', members: ['@alice'] };
    await setStorage(serviceWorker, { lists: { '친구들': list } });
    await mockXPage(context, '/i/lists/123', 'synthetic/list-main.html');
    const page = await context.newPage();
    await page.goto('https://x.com/i/lists/123'); // 제목 "Core Members"
    await page.waitForTimeout(1000);
    for (const url of ['/i/lists/999', '/i/lists/888/members']) {
      await page.evaluate((next) => {
        history.pushState({}, '', next);
        document.body.appendChild(document.createElement('div'));
      }, url);
      await page.waitForTimeout(2500);
    }
    expect(await getLists(serviceWorker)).toEqual({ '친구들': list });
    expect(await page.evaluate(() => [sessionStorage.getItem('ag_list_name_999'), sessionStorage.getItem('ag_list_name_888')])).toEqual([null, null]);
  });

  for (const [layout, prefix] of [['예전 화면', ''], ['새 화면', 'new-']]) {
    test(`${layout}: 저장된 리스트가 없을 때 이미 떠 있던 트윗에도, 첫 리스트를 추가하면 바로 배지가 붙음`, async ({ context, serviceWorker }) => {
      await mockXPage(context, '/home', `synthetic/${prefix}home-timeline.html`);
      const page = await context.newPage();
      await page.goto('https://x.com/home');
      await page.waitForTimeout(4000); // 화면을 여는 동안의 반복 처리(3초)가 끝난 뒤
      await setStorage(serviceWorker, { lists: { '친구': { color: '#ff0000', mode: 'normal', members: ['@alice'] } } });
      await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveText(['친구']);
    });

    test(`${layout}: 다른 탭에서 저장한 새 리스트 이름을, 이 탭이 예전에 읽어 둔 이름으로 되돌리지 않음`, async ({ context, serviceWorker }) => {
      const list = { color: '#123456', mode: 'normal', listId: '123', members: ['@alice'] };
      await setStorage(serviceWorker, { lists: { 'Core Members': list } });
      await mockXPage(context, '/i/lists/123', `synthetic/${prefix}list-main.html`);
      const page = await context.newPage();
      await page.goto('https://x.com/i/lists/123');
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ag_list_name_123'))).toBe('Core Members');

      await setStorage(serviceWorker, { lists: { '새 이름': list } });
      await mockXPage(context, '/i/lists/123/members', `synthetic/${prefix}list-members.html`);
      await page.goto(MEMBERS_URL);
      await expect.poll(() => getLists(serviceWorker)).toEqual({ '새 이름': { ...list, members: ['@alice', '@bob', '@dave_dev'] } });
    });
  }
});

// 새 X 화면(2026-12): data-testid 가 없는 구조. 페이지는 synthetic/new-*.html
test.describe('새 X 화면 (2026-12 구조)', () => {
  const LISTS = {
    '친구': { color: '#ff0000', mode: 'highlight', members: ['@alice'] },
    '동료': { color: '#00aa00', mode: 'normal', members: ['@bob'] }
  };
  const entryOf = async sw => Object.entries(await getLists(sw)).map(([name, l]) => [name, l.members]);
  // 불러온 줄이 20의 배수일 때 자동 정리 전에 기다리는 시간(10초)보다 길게
  const WAIT_PAST_FULL_PAGES_SETTLE_MS = 11_500;
  // 이전 화면의 줄이 일부만 남았을 때 새 화면의 것으로 보기까지의 시간(10초)보다 길게
  const WAIT_PAST_LEFTOVER_MS = 11_500;

  async function open(context, urlPath, fixture, hash = '') {
    await mockXPage(context, urlPath, `synthetic/${fixture}`);
    const page = await context.newPage();
    await page.goto(`https://x.com${urlPath}${hash}`);
    return page;
  }
  // 요소가 실제로 보이는 진하기: 부모들의 opacity 를 모두 곱한 값
  const opacityOf = locator => locator.first().evaluate((el) => {
    let opacity = 1;
    for (let e = el; e; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
    return Math.round(opacity * 100) / 100;
  });

  test('타임라인: 일반 · 답글 · 인용 · 재게시 트윗의 작성자에게만 배지 (답글 대상 · 본문 속 언급 · 재게시한 사람 · "@alice" 라는 표시 이름은 아님)', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: LISTS });
    const page = await open(context, '/home', 'new-home-timeline.html');
    const badges = id => page.locator(`[data-fixture-id="${id}"] .ag-list-badge`);

    await expect(badges('t-alice')).toHaveText(['친구']);
    await expect(badges('t-bob-reply')).toHaveText(['동료']);
    await expect(badges('t-bob-repost')).toHaveText(['동료']);
    await expect(badges('t-bob-photo')).toHaveText(['동료']);
    await expect(badges('t-dave')).toHaveCount(0);
    await expect(badges('t-ad')).toHaveCount(0);

    // 인용: 인용된 작성자에게만 미니 배지, 강조 테두리는 원 작성자 기준
    await expect(badges('t-carol-quote')).toHaveText(['친구']);
    await expect(badges('quote-card')).toHaveClass(/mini-badge/);
    await expect(page.locator('[data-fixture-id="t-carol-quote"]')).toHaveCSS('border-left-width', '0px');
    await expect(page.locator('[data-fixture-id="t-alice"]')).toHaveCSS('border-left-width', '4px');

    // 배지는 이름과 @핸들 사이
    await expect(page.locator('[data-fixture-id="t-alice"] .name > :last-child')).toHaveClass('ag-badges-wrapper');
  });

  test('트윗 하나를 연 화면: 그 트윗과 답글 모두 배지', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: LISTS });
    const page = await open(context, '/alice/status/3001', 'new-status.html');
    await expect(page.locator('[data-fixture-id="t-focal"] .ag-list-badge')).toHaveText(['친구']);
    await expect(page.locator('[data-fixture-id="focal-names"] .ag-list-badge')).toHaveCount(1);
    await expect(page.locator('[data-fixture-id="t-reply"] .ag-list-badge')).toHaveText(['동료']);
  });

  test('배지가 여러 줄이 되어도 본문과 겹치지 않고, 이름이 남을 자리를 둠. 한 줄이면 본문 위치는 그대로', async ({ context, serviceWorker }) => {
    const many = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`아주 긴 리스트 이름 ${i}`, { color: '#123456', mode: 'normal', members: ['@alice'] }]));
    await setStorage(serviceWorker, { lists: many, displaySettings: { maxBadges: 0 } });
    const page = await open(context, '/home', 'new-home-timeline.html');
    const alice = page.locator('[data-fixture-id="t-alice"]');
    await expect(alice.locator('.ag-list-badge')).toHaveCount(8);

    const read = () => alice.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      const rect = s => { const e = el.querySelector(s); return e && e.getBoundingClientRect(); };
      const badges = rect('.ag-badges-wrapper');
      return { badgesBottom: badges ? badges.bottom - top : 0, badgesHeight: badges ? badges.height : 0, nameWidth: rect('.name a').width, textTop: rect('[id$="-text"]').top - top };
    });
    const wrapped = await read();
    expect(wrapped.badgesHeight, '여러 줄로 나뉨').toBeGreaterThan(30);
    expect(wrapped.textTop).toBeGreaterThanOrEqual(wrapped.badgesBottom - 1);
    expect(wrapped.nameWidth).toBeGreaterThan(40);

    await setStorage(serviceWorker, { lists: { '친구': LISTS['친구'] } });
    await expect(alice.locator('.ag-list-badge')).toHaveText(['친구']);
    const oneLine = await read();
    await setStorage(serviceWorker, { lists: {} });
    await expect(alice.locator('.ag-list-badge')).toHaveCount(0);
    expect((await read()).textTop).toBe(oneLine.textTop);
  });

  test('좁은 화면에서 배지가 많아도 이름이 사라지지 않음 (인용 카드 포함)', async ({ context, serviceWorker }) => {
    const three = Object.fromEntries(['가', '나', '다'].map(n => [`아주 긴 리스트 이름 ${n}`, { color: '#123456', mode: 'normal', members: ['@alice'] }]));
    await setStorage(serviceWorker, { lists: three });
    await mockXPage(context, '/home', 'synthetic/new-home-timeline.html');
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('https://x.com/home');
    await page.addStyleTag({ content: 'main { width: 390px !important; }' });
    for (const id of ['t-alice', 'quote-card']) {
      const tweet = page.locator(`[data-fixture-id="${id}"]`);
      await expect(tweet.locator('.ag-list-badge')).toHaveCount(3);
      expect(await tweet.locator('.name > :first-child').first().evaluate(e => e.getBoundingClientRect().width), id).toBeGreaterThan(20);
    }
  });

  test('X 가 이름 줄만 새로 그려 배지가 사라져도 다시 붙임', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: LISTS });
    const page = await open(context, '/home', 'new-home-timeline.html');
    const badge = page.locator('[data-fixture-id="t-alice"] .ag-list-badge');
    await expect(badge).toHaveText(['친구']);
    await page.waitForTimeout(3500); // 화면을 연 직후의 반복 처리가 끝난 뒤
    const removed = await page.evaluate(() => {
      const block = document.querySelector('[data-fixture-id="t-alice"] [id$="-author"]');
      const fresh = block.cloneNode(true);
      fresh.querySelectorAll('.ag-badges-wrapper').forEach(w => w.remove());
      block.replaceWith(fresh);
      return document.querySelectorAll('[data-fixture-id="t-alice"] .ag-list-badge').length;
    });
    expect(removed).toBe(0);
    await expect(badge).toHaveText(['친구']);
  });

  test('흐리게 모드: 본문 · 프로필 사진 · 사진 · 버튼 · 인용 본문만 한 번씩 흐리게, 이름 · 배지 · @핸들은 또렷하게', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: { '뉴스': { color: '#0b74c4', mode: 'dim', members: ['@bob', '@carol'] } } });
    const page = await open(context, '/home', 'new-home-timeline.html');
    const bob = page.locator('[data-fixture-id="t-bob-photo"]');
    await expect(bob).toHaveAttribute('data-ag-dim', 'body');

    for (const dimmed of ['[id$="-text"]', '.who img', '[data-fixture-id="photo"] img', '[role="group"] button']) {
      expect(await opacityOf(bob.locator(dimmed)), dimmed).toBe(0.45);
    }
    for (const clear of ['.name div[dir]', '.ag-list-badge', '.handle span[dir]']) {
      expect(await opacityOf(bob.locator(clear)), clear).toBe(1);
    }
    const quote = page.locator('[data-fixture-id="quote-card"]');
    expect(await opacityOf(quote.locator('div > div[dir="auto"]'))).toBe(0.45);
    expect(await opacityOf(quote.locator('.name div[dir]'))).toBe(1);
    expect(await opacityOf(page.locator('[data-fixture-id="t-dave"] [id$="-text"]')), '다른 사람의 트윗').toBe(1);
  });

  test('리스트 첫 화면: 실제 이름을 기억하고, 임시 이름("리스트 (ID)")으로 저장된 리스트의 이름을 바꿈', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { '리스트 (123)': { color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice'] } }
    });
    const page = await open(context, '/i/lists/123', 'new-list-main.html');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ag_list_name_123'))).toBe('Core Members');
    await expect.poll(() => getLists(serviceWorker)).toEqual({
      'Core Members': { color: '#ff0055', mode: 'dim', listId: '123', members: ['@alice'] }
    });
  });

  test('예전 버전이 "X에서 @owner/이름" 으로 바꿔 저장한 리스트: 배지는 원래 이름으로 보이고, 팝업을 열면 저장된 이름도 되돌림', async ({ context, serviceWorker, extensionId }) => {
    const saved = { color: '#ff0055', mode: 'normal', listId: '123', members: ['@alice'] };
    await setStorage(serviceWorker, { lists: { 'X에서 @owner/Core Members': saved } });
    const page = await open(context, '/home', 'new-home-timeline.html');
    await expect(page.locator('[data-fixture-id="t-alice"] .ag-list-badge')).toHaveText(['Core Members']);
    await openPopup(context, extensionId);
    await expect.poll(() => getLists(serviceWorker)).toEqual({ 'Core Members': saved });
  });

  test('화면을 옮기는 순간 이전 리스트의 첫 화면이 남아 있어도, 그 이름을 다른 리스트의 이름으로 쓰지 않음', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, { lists: { '다른 리스트': { color: '#ff0055', mode: 'normal', listId: '999', members: ['@x'] } } });
    const page = await open(context, '/i/lists/999', 'new-list-main.html');
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => sessionStorage.getItem('ag_list_name_999'))).toBe(null);
    expect(Object.keys(await getLists(serviceWorker))).toEqual(['다른 리스트']);
  });

  test('멤버 화면: 보이는 멤버만 저장(소개 글의 링크 · 사이드바 제외)하고, 이름은 리스트 첫 화면에서 읽은 것을 씀', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/i/lists/123', 'synthetic/new-list-main.html');
    const page = await open(context, '/i/lists/123/members', 'new-list-members.html');
    await expect.poll(() => entryOf(serviceWorker)).toEqual([['리스트 (123)', ['@alice', '@bob', '@dave_dev']]]);

    await page.goto('https://x.com/i/lists/123');
    await expect.poll(() => entryOf(serviceWorker)).toEqual([['Core Members', ['@alice', '@bob', '@dave_dev']]]);
  });

  test('멤버 화면: 목록 전체가 보이면 뺀 멤버를 지움', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'normal', listId: '123', members: ['@alice', '@bob', '@gone_user'] } }
    });
    await open(context, '/i/lists/123/members', 'new-list-members.html');
    await expect.poll(() => entryOf(serviceWorker), { timeout: 10_000 }).toEqual([['Core Members', ['@alice', '@bob', '@dave_dev']]]);
  });

  // 저장된 멤버의 절반 이하만 못 본 상태여야 함 (절반이 넘으면 이 검사와 상관없이 지우지 않음)
  test('멤버 화면: 불러온 줄의 끝까지 내려도 더 불러오는 중이면 아무도 지우지 않음 (20명씩 불러오는데 아직 30명 중 20명)', async ({ context, serviceWorker }) => {
    const all = Array.from({ length: 30 }, (_, i) => '@member' + String(i + 1).padStart(2, '0'));
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'normal', listId: '123', members: [...all, '@gone_user'] } }
    });
    const html = readFixture('synthetic/new-list-members.html');
    expect(html).toContain('const LOAD_MS = 300;');
    await context.route('https://x.com/i/lists/123/members', route => route.fulfill({
      status: 200, contentType: 'text/html; charset=utf-8', body: html.replace('const LOAD_MS = 300;', 'const LOAD_MS = 1e8;')
    }));
    const page = await context.newPage();
    await page.goto(`${MEMBERS_URL}#30`);
    // 맨 위부터 건너뛰지 않고 불러온 끝까지
    for (let i = 0; i < 12; i++) {
      await page.evaluate(() => window.scrollBy(0, 300));
      await page.waitForTimeout(300);
    }
    await expect(page.locator('[role="status"]')).toBeVisible();
    await page.waitForTimeout(WAIT_PAST_FULL_PAGES_SETTLE_MS);
    expect((await getLists(serviceWorker))['Core Members'].members).toEqual([...all, '@gone_user']);
  });

  test('[끝까지 스캔]: 20명씩 더 불러오는 멤버 화면을 끝까지 읽고 뺀 멤버만 알려 줌', async ({ context, serviceWorker }) => {
    await setStorage(serviceWorker, {
      lists: { 'Core Members': { color: '#123456', mode: 'normal', listId: '123', members: ['@member01', '@gone_user'] } }
    });
    const page = await open(context, '/i/lists/123/members', 'new-list-members.html', '#45');
    await page.waitForTimeout(500);
    const tabId = await findXTabId(serviceWorker);
    expect((await sendToTab(serviceWorker, tabId, { action: 'autoScanStart' })).state).toBe('running');
    await expect.poll(async () => (await sendToTab(serviceWorker, tabId, { action: 'autoScanStatus' })).state, { timeout: 45_000, intervals: [500] }).toBe('done');
    const preview = await sendToTab(serviceWorker, tabId, { action: 'replacePreview' });
    expect(preview.seenCount).toBe(45);
    expect(preview.removed).toEqual(['@gone_user']);
  });

  for (const [label, damage] of [['빠져 있으면', 'remove'], ['자리만 차지하고 비어 있으면', 'replaceChildren']]) test(`멤버 목록의 중간 줄이 ${label}, 맨 위와 맨 끝이 보여도 저장된 멤버를 지우지 않음`, async ({ context, serviceWorker }) => {
    const members = ['@alice', '@bob', '@dave_dev'];
    await setStorage(serviceWorker, { lists: { 'Core Members': { color: '#123456', mode: 'normal', listId: '123', members } } });
    await mockXPage(context, '/i/lists/123/members', 'synthetic/new-list-members.html');
    const page = await context.newPage();
    // 목록이 그려지자마자(확장 프로그램이 읽기 전에) 가운데 줄을 없애거나 비움
    await page.addInitScript((method) => {
      new MutationObserver(() => {
        const row = document.querySelector('#member-rows > li[data-index="1"]');
        if (row?.childElementCount) row[method]();
      }).observe(document, { childList: true, subtree: true });
    }, damage);
    await page.goto(MEMBERS_URL);
    await expect(page.locator('#member-rows [data-href]')).toHaveCount(2);
    await page.waitForTimeout(5000);
    expect((await getLists(serviceWorker))['Core Members'].members).toEqual(members);
  });

  test('[끝까지 스캔]: 불러온 멤버가 딱 20명이면, 다음 쪽이 늦게 올 수 있으므로 더 기다린 뒤 끝냄', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/members', 'new-list-members.html', '#20');
    await page.waitForTimeout(500);
    const tabId = await findXTabId(serviceWorker);
    const status = async () => (await sendToTab(serviceWorker, tabId, { action: 'autoScanStatus' })).state;
    await sendToTab(serviceWorker, tabId, { action: 'autoScanStart' });
    await page.waitForTimeout(9000);
    expect(await status()).toBe('running');
    await expect.poll(status, { timeout: 20_000, intervals: [500] }).toBe('done');
  });

  test('내 리스트의 멤버 관리 창에서 [삭제]를 눌러 뺀 멤버는 저장된 리스트에서도 빠짐', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/members/suggested', 'new-list-manage.html');
    await expect.poll(() => entryOf(serviceWorker)).toEqual([['Core Members', ['@alice', '@bob', '@dave_dev']]]);
    await page.evaluate(() => {
      const button = document.querySelector('[data-href="/alice"] button');
      // X 처럼 요소는 그대로 두고 속성과 글자만 바꿈. 연결이 느리면 누르고 한참 뒤에 바뀔 수 있음
      button.addEventListener('click', () => setTimeout(() => {
        button.setAttribute('aria-pressed', 'false');
        button.firstChild.nodeValue = '추가';
      }, 4000));
    });
    await page.click('[data-href="/alice"] button');
    await expect.poll(() => entryOf(serviceWorker), { timeout: 10_000 }).toEqual([['Core Members', ['@bob', '@dave_dev']]]);
  });

  test('내 리스트의 멤버 관리 창에서 [삭제]한 사람의 줄이 곧바로 사라져도, 저장된 리스트에서 빠짐', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/members/suggested', 'new-list-manage.html');
    await expect.poll(() => entryOf(serviceWorker)).toEqual([['Core Members', ['@alice', '@bob', '@dave_dev']]]);
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      const list = document.querySelector('#member-rows');
      const height = list.firstElementChild.offsetHeight;
      list.querySelector('[data-href="/alice"] button').setAttribute('aria-pressed', 'false');
      setTimeout(() => {
        list.querySelector('[data-href="/alice"]').closest('li').remove();
        Array.from(list.children).forEach((row, i) => {
          row.dataset.index = i;
          row.style.transform = `translateY(${i * height}px)`;
        });
        list.style.height = `${list.children.length * height}px`;
      }, 50);
    });
    await expect.poll(() => entryOf(serviceWorker), { timeout: 10_000 }).toEqual([['Core Members', ['@bob', '@dave_dev']]]);
  });

  test('내 리스트의 멤버 관리 창: 멤버 탭의 멤버만 저장하고(방금 뺀 사람 제외), 추천됨 탭에서는 저장하지 않음. 이름은 뒤의 리스트 화면에서', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/members/suggested', 'new-list-manage.html');
    const expected = [['Core Members', ['@alice', '@bob', '@dave_dev']]];
    await expect.poll(() => entryOf(serviceWorker)).toEqual(expected);

    await page.click('[data-tab="suggested"]');
    await page.waitForTimeout(1000);
    const tabId = await findXTabId(serviceWorker);
    expect(await sendToTab(serviceWorker, tabId, { action: 'scrapeNow' })).toEqual({ success: false, message: 'err.suggestedTab' });
    expect(await entryOf(serviceWorker)).toEqual(expected);
  });

  test('화면을 옮길 때 주소가 먼저 바뀌고 이전 화면의 사람들이 잠시 남아 있어도, 새 리스트의 멤버로 저장하지 않음', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/subscribers', 'new-list-members.html');
    await expect(page.locator('#member-rows > li')).toHaveCount(3);
    await page.evaluate(() => {
      history.pushState({}, '', '/i/lists/456/members');
      document.body.appendChild(document.createElement('div'));
      // 그 사이 X 가 이전 화면의 줄 하나를 새 요소로 다시 그림
      setTimeout(() => {
        const row = document.querySelector('#member-rows > li');
        row.replaceWith(row.cloneNode(true));
      }, 600);
    });
    await page.waitForTimeout(WAIT_PAST_LEFTOVER_MS); // 연결이 느려 이전 화면이 오래 남아 있어도
    expect(await getLists(serviceWorker)).toEqual({});

    await page.evaluate(() => {
      document.querySelector('main').innerHTML = '<ul style="height: 108px; position: relative;"><li data-index="0" style="position: absolute; height: 108px; transform: translateY(0px);">' +
        '<div role="link" tabindex="0" data-navigation-stop data-href="/carol"><span dir="ltr">@carol</span></div></li></ul>';
    });
    await expect.poll(() => entryOf(serviceWorker)).toEqual([['리스트 (456)', ['@carol']]]);
  });

  for (const [layout, urlPath, fixture, hash, firstMember] of [
    ['새 화면', '/i/lists/123/subscribers', 'new-list-members.html', '#45', '[data-href="/member01"]'],
    ['예전 화면', '/i/lists/123/followers', 'list-members-virtual.html', '', 'a[href="/member01"]']
  ]) {
    test(`화면을 옮기는 동안 이전 화면이 스크롤되어 새로 그려진 사람들도, 새 리스트의 멤버로 저장하지 않음 (${layout})`, async ({ context, serviceWorker }) => {
      const page = await open(context, urlPath, fixture, hash);
      await expect(page.locator(firstMember).first()).toBeVisible();
      await page.waitForTimeout(1000);
      await page.evaluate(() => {
        history.pushState({}, '', '/i/lists/456/members');
        window.scrollTo(0, 1400);
      });
      await expect(page.locator(firstMember)).toHaveCount(0);
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.scrollTo(0, 1600));
      await page.waitForTimeout(WAIT_PAST_LEFTOVER_MS);
      expect(await getLists(serviceWorker)).toEqual({});
    });
  }

  test('다른 리스트의 멤버 화면으로 옮길 때 X 가 같은 사람의 줄을 그대로 다시 써도, 잠시 뒤 새 리스트의 멤버로 저장함', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/members', 'new-list-members.html');
    await expect.poll(() => entryOf(serviceWorker)).toEqual([['리스트 (123)', ['@alice', '@bob', '@dave_dev']]]);
    await page.evaluate(() => {
      history.pushState({}, '', '/i/lists/456/members');
      document.querySelector('[data-href="/bob"]').setAttribute('data-href', '/carol');
      document.querySelector('[data-href="/dave_dev"]').closest('li').remove();
      document.getElementById('member-rows').style.height = '216px';
    });
    await expect.poll(async () => (await getLists(serviceWorker))['리스트 (456)']?.members, { timeout: 15_000 }).toEqual(['@alice', '@carol']);
    expect((await getLists(serviceWorker))['리스트 (123)'].members).toEqual(['@alice', '@bob', '@dave_dev']);
  });

  test('리스트 첫 화면이 나오자마자(1초 안에) 멤버 화면으로 옮겨도, 임시 이름이 아니라 실제 이름으로 저장함', async ({ context, serviceWorker }) => {
    const page = await open(context, '/home', 'new-home-timeline.html');
    await page.waitForTimeout(1000);
    const show = (url, fixture, wait) => page.evaluate(async ([next, html, ms]) => {
      history.pushState({}, '', next);
      await new Promise(resolve => setTimeout(resolve, 200)); // 주소가 먼저 바뀌고 화면은 조금 뒤에 나옴
      document.querySelector('main').replaceWith(new DOMParser().parseFromString(html, 'text/html').querySelector('main'));
      await new Promise(resolve => setTimeout(resolve, ms));
    }, [url, readFixture(`synthetic/${fixture}`), wait]);
    await show('/i/lists/123', 'new-list-main.html', 400);
    await page.evaluate(() => history.pushState({}, '', '/i/lists/123/members'));
    await page.evaluate(() => {
      document.querySelector('main').innerHTML = '<ul style="height: 108px; position: relative;"><li data-index="0" style="position: absolute; height: 108px; transform: translateY(0px);">' +
        '<div role="link" tabindex="0" data-navigation-stop data-href="/alice"><span dir="ltr">@alice</span></div></li></ul>';
    });
    await expect.poll(() => entryOf(serviceWorker)).toEqual([['Core Members', ['@alice']]]);
  });

  test('멤버 화면을 쉬지 않고 끝까지 스크롤해도, 지나간 멤버까지 모두 저장함', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/members', 'new-list-members.html', '#45');
    await expect.poll(async () => (await entryOf(serviceWorker))[0]?.[1].length).toBeGreaterThan(0);
    for (let i = 0; i < 24; i++) {
      await page.evaluate(() => window.scrollBy(0, 220));
      await page.waitForTimeout(100);
    }
    await expect.poll(async () => (await entryOf(serviceWorker))[0][1].length).toBe(45);
  });

  test('팔로워 화면(/subscribers)의 사람들은 저장하지 않음', async ({ context, serviceWorker }) => {
    const page = await open(context, '/i/lists/123/subscribers', 'new-list-members.html');
    await page.waitForTimeout(1500);
    expect(await getLists(serviceWorker)).toEqual({});
    const tabId = await findXTabId(serviceWorker);
    expect((await sendToTab(serviceWorker, tabId, { action: 'scrapeNow' })).message).toBe('err.followers');
  });

  test('홈 · 알림 · 멤버 화면에서 "X 화면 구조가 바뀌었다"는 경고를 기록하지 않음', async ({ context, serviceWorker }) => {
    await mockXPage(context, '/notifications', 'synthetic/new-notifications.html');
    await mockXPage(context, '/i/lists/123/members', 'synthetic/new-list-members.html');
    const page = await open(context, '/home', 'new-home-timeline.html');
    for (const url of ['https://x.com/home', 'https://x.com/notifications', MEMBERS_URL]) {
      await page.goto(url);
      await page.waitForTimeout(3500);
      expect((await getStorage(serviceWorker, ['structureHealth'])).structureHealth, url).toBeUndefined();
    }
  });
});
