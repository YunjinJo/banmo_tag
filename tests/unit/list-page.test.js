// tests/unit/list-page.test.js — extension/shared/list-page.js 단위 테스트
// tests/test-runner.html 이 불러옵니다 (describe · it · assert… 도 거기에 있음). 실행 방법은 tests/unit/README.md

describe('리스트 URL 파싱 및 수집 차단 정책 (parseListUrl & getScrapeBlockReason)', () => {
  const sandbox = document.getElementById('sandbox');

  it('/i/lists/:id 및 /members, /followers URL 정확히 판별', () => {
    const mainInfo = parseListUrl('https://x.com/i/lists/123456789');
    assert(mainInfo !== null, '리스트 URL은 객체를 반환해야 함');
    assertEqual(mainInfo.isMain, true);
    assertEqual(mainInfo.isMembers, false);
    assertEqual(mainInfo.isFollowers, false);
    assertEqual(mainInfo.listId, '123456789');

    const membersInfo = parseListUrl('/i/lists/123456789/members');
    assertEqual(membersInfo.isMembers, true);
    assertEqual(membersInfo.isMain, false);

    const followersInfo = parseListUrl('/i/lists/123456789/followers');
    assertEqual(followersInfo.isFollowers, true);

    // 새 X 화면의 주소: 멤버 관리 창, 팔로워, 정보 수정 창
    const manageInfo = parseListUrl('/i/lists/123456789/members/suggested');
    assertEqual(manageInfo.listId, '123456789');
    assertEqual(manageInfo.isMembers, true);
    assertEqual(parseListUrl('/i/lists/123456789/subscribers').isFollowers, true);
    const editInfo = parseListUrl('/i/lists/123456789/info');
    assertEqual(editInfo.isMain, false, '첫 화면이 아님');
    assertEqual(editInfo.isMembers, false);

    const homeInfo = parseListUrl('https://x.com/home');
    assertEqual(homeInfo, null);
  });

  it('비리스트 페이지 및 팔로워(/followers) 페이지는 자동/수동 모두 차단 사유 반환', () => {
    sandbox.innerHTML = '<div></div>';
    assertEqual(getScrapeBlockReason(parseListUrl('/home'), sandbox, null, true), 'err.notListPage', '비리스트 페이지 차단');
    assertEqual(getScrapeBlockReason(parseListUrl('/i/lists/123/followers'), sandbox, null, true), 'err.followers', '팔로워 뷰 차단');
  });

  it('"추천" 또는 "Suggested" 탭이 활성화된 경우 자동/수동 모두 차단 사유 반환', () => {
    sandbox.innerHTML = `
      <div role="dialog" id="dlg">
        <div role="tab" aria-selected="true">추천</div>
      </div>
    `;
    const dlg = sandbox.querySelector('#dlg');
    const urlInfo = parseListUrl('/i/lists/123/members');
    assertEqual(getScrapeBlockReason(urlInfo, dlg, dlg, false), 'err.suggestedTab', '자동 수집 추천 탭 차단');
    assertEqual(getScrapeBlockReason(urlInfo, dlg, dlg, true), 'err.suggestedTab', '수동 수집 추천 탭 차단');
  });

  it('일반 리스트 타임라인(/i/lists/:id, 모달 없음)은 자동 수집 차단, 수동 수집은 허용(null)', () => {
    sandbox.innerHTML = '<div id="main"></div>';
    const urlInfo = parseListUrl('/i/lists/123');
    assertEqual(getScrapeBlockReason(urlInfo, sandbox, null, false), 'err.autoMembersOnly', '일반 타임라인 자동 수집 차단');
    assertEqual(getScrapeBlockReason(urlInfo, sandbox, null, true), null);
  });

  it('멤버 뷰(/members)에서 "구성원" 탭 활성화 시 자동 수집 정상 허용(null)', () => {
    sandbox.innerHTML = `
      <div role="dialog" id="dlg">
        <div role="tab" aria-selected="true">구성원</div>
      </div>
    `;
    const dlg = sandbox.querySelector('#dlg');
    const urlInfo = parseListUrl('/i/lists/123/members');
    assertEqual(getScrapeBlockReason(urlInfo, dlg, dlg, false), null);
  });
});

describe('팝업 [가져오기] 대상 탭 검사 (getSyncTabError)', () => {
  it('탭 자체가 없을 때만 "활성화된 탭을 찾을 수 없습니다"', () => {
    assertEqual(getSyncTabError(undefined), 'err.noActiveTab');
  });

  it('url 이 없는 탭(tabs 권한 없음 → X 가 아닌 탭)은 "X 페이지가 아닙니다"로 안내', () => {
    assertEqual(getSyncTabError({ id: 3 }), 'err.notXTab');
    assertEqual(getSyncTabError({ id: 3, url: 'https://example.com/' }), 'err.notXTab');
    assertEqual(translate('ko', getSyncTabError({ id: 3 })), '현재 탭이 X(Twitter) 페이지가 아닙니다.', '팝업은 문구 키를 고른 언어로 보여 줌');
  });

  it('x.com / twitter.com 탭은 통과(null)', () => {
    assertEqual(getSyncTabError({ id: 3, url: 'https://x.com/i/lists/1/members' }), null);
    assertEqual(getSyncTabError({ id: 3, url: 'https://mobile.twitter.com/home' }), null);
  });
});

describe('화면에서 리스트 이름 읽기 (getMemberListDialog, firstValidCleanName, getListNameFromPage)', () => {
  // 가짜 X 화면: 탭 제목과 본문 HTML 로 별도 문서를 만듦 (테스트 러너 화면과 섞이지 않게)
  function makePage(title, bodyHtml) {
    const page = document.implementation.createHTMLDocument(title);
    page.body.innerHTML = bodyHtml;
    return page;
  }

  // content.js 가 넘기는 sessionStorage 캐시 대신 쓰는 가짜 캐시
  function makeCache(initial) {
    const store = Object.assign({}, initial);
    return {
      store,
      get: key => (key in store ? store[key] : null),
      set: (key, value) => { store[key] = value; }
    };
  }

  const mainUrl = parseListUrl('/i/lists/123');
  const membersUrl = parseListUrl('/i/lists/123/members');

  it('getMemberListDialog: 제목에 멤버·구성원·Member 가 있거나 UserCell 이 있는 창만 멤버 창으로 봄', () => {
    const other = makePage('', '<div role="dialog"><h2>게시하기</h2></div>');
    assertEqual(getMemberListDialog(other), null);

    const byTitle = makePage('', '<div role="dialog" id="post"><h2>게시하기</h2></div><div role="dialog" id="members"><h2>리스트 멤버</h2></div>');
    assertEqual(getMemberListDialog(byTitle).id, 'members');

    const byCell = makePage('', '<div role="dialog" id="cells"><div data-testid="UserCell"></div></div>');
    assertEqual(getMemberListDialog(byCell).id, 'cells');
  });

  it('firstValidCleanName: 시스템 단어와 건너뛸 글자를 지나 처음 나오는 올바른 이름', () => {
    const page = makePage('', '<h2>리스트</h2><h2>팔로우 추천</h2><h2>테크 뉴스 (@me)</h2><h2>다른 이름</h2>');
    const headings = page.querySelectorAll('h2');
    assertEqual(firstValidCleanName(headings, text => text.includes('팔로우 추천')), '테크 뉴스');
    assertEqual(firstValidCleanName(page.querySelectorAll('h3')), '');
  });

  it('리스트 메인 화면: 본문 제목을 이름으로 읽고 캐시에 적어 둠', () => {
    const page = makePage('X', '<main><h2>팔로우 추천</h2><h2>테크 뉴스</h2></main>');
    const cache = makeCache();
    assertEqual(getListNameFromPage(page, mainUrl, null, cache), '테크 뉴스');
    assertDeepEqual(cache.store, { ag_list_name_123: '테크 뉴스' });
  });

  it('멤버 창이 떠 있으면 배경 화면의 제목·탭 제목은 읽지 않고, 캐시에 적어 둔 이름을 씀', () => {
    const page = makePage('내 홈 타임라인', '<main><h2>내 홈 타임라인</h2></main><div role="dialog"><h2>리스트 멤버</h2></div>');
    const dialog = getMemberListDialog(page);
    assertEqual(getListNameFromPage(page, membersUrl, dialog, makeCache({ ag_list_name_123: '테크 뉴스' })), '테크 뉴스');
  });

  // 리스트 화면에서 [멤버]를 눌러 연 멤버 창: 배경이 그 리스트 화면 (실제 X: 본문 제목 + "64 멤버" · "팔로워" 링크, 탭 제목 "@owner/이름 / X")
  const LIST_BACKGROUND = '<div data-testid="primaryColumn"><h2>테크 뉴스</h2>' +
    '<a href="/i/lists/123/members">64 멤버</a><a href="/i/lists/123/followers">2.6천 팔로워</a></div>';
  const MEMBERS_DIALOG = '<div role="dialog"><h2>리스트 멤버</h2><div data-testid="UserCell"></div></div>';

  it('isListPageBehindDialog: 배경 본문에 이 리스트의 멤버 · 팔로워 링크가 있을 때만 리스트 화면으로 봄', () => {
    const overList = makePage('@owner/테크 뉴스 / X', LIST_BACKGROUND + MEMBERS_DIALOG);
    assertEqual(isListPageBehindDialog(overList, membersUrl, getMemberListDialog(overList)), true);

    const followersOnly = makePage('', '<div data-testid="primaryColumn"><a href="/i/lists/123/followers">팔로워</a></div>' + MEMBERS_DIALOG);
    assertEqual(isListPageBehindDialog(followersOnly, membersUrl, getMemberListDialog(followersOnly)), true);

    const byUserPath = makePage('', '<div data-testid="primaryColumn"><a href="/owner/lists/tech/members">멤버</a></div>' + MEMBERS_DIALOG);
    assertEqual(isListPageBehindDialog(byUserPath, parseListUrl('/owner/lists/tech/members'), getMemberListDialog(byUserPath)), true);

    const overHome = makePage('홈 / X', '<div data-testid="primaryColumn"><h2>내 홈 타임라인</h2><a href="/alice">Alice</a></div>' + MEMBERS_DIALOG);
    assertEqual(isListPageBehindDialog(overHome, membersUrl, getMemberListDialog(overHome)), false);

    const otherList = makePage('', '<div data-testid="primaryColumn"><h2>다른 리스트</h2><a href="/i/lists/999/members">멤버</a></div>' + MEMBERS_DIALOG);
    assertEqual(isListPageBehindDialog(otherList, membersUrl, getMemberListDialog(otherList)), false, '다른 리스트의 화면');

    const mainLinkOnly = makePage('', '<div data-testid="primaryColumn"><a href="/i/lists/123">리스트</a></div>' + MEMBERS_DIALOG);
    assertEqual(isListPageBehindDialog(mainLinkOnly, membersUrl, getMemberListDialog(mainLinkOnly)), false, '리스트 첫 화면 링크만으로는 아님');

    assertEqual(isListPageBehindDialog(overList, membersUrl, null), false, '멤버 창이 없으면 false');

    const column = document.createElement('main');
    column.innerHTML = '<article><a href="/i/lists/123/members">link</a></article>';
    assertEqual(isListPageColumn(column, membersUrl), false, '트윗 속 링크만으로는 아님');
    column.innerHTML += '<a href="/i/lists/123/members">3 멤버</a>';
    assertEqual(isListPageColumn(column, membersUrl), true);
    assertEqual(isListPageBehindDialog(overList, null, getMemberListDialog(overList)), false);
  });

  it('리스트 화면 위에 뜬 멤버 창: 캐시가 없어도 배경 본문 제목을 이름으로 읽고(믿을 만함) 캐시에 적어 둠', () => {
    const page = makePage('@owner/테크 뉴스 / X', LIST_BACKGROUND + MEMBERS_DIALOG);
    const cache = makeCache();
    const info = {};
    assertEqual(getListNameFromPage(page, membersUrl, getMemberListDialog(page), cache, info), '테크 뉴스');
    assertEqual(info.reliable, true);
    assertDeepEqual(cache.store, { ag_list_name_123: '테크 뉴스' });

    // 본문 제목이 없으면 탭 제목("@owner/테크 뉴스 / X")에서
    const titleOnly = makePage('@owner/테크 뉴스 / X', '<div data-testid="primaryColumn"><a href="/i/lists/123/members">64 멤버</a></div>' + MEMBERS_DIALOG);
    assertEqual(getListNameFromPage(titleOnly, membersUrl, getMemberListDialog(titleOnly)), '테크 뉴스');
  });

  it('리스트 화면을 불러오는 중의 탭 제목 "@undefined/undefined / X" 는 이름으로 읽지 않음 (캐시에도 적지 않음)', () => {
    // 실제 X: 제목이 "X" → "@undefined/undefined / X" → "리스트 / X" → "@owner/이름 / X" 순서로 바뀌고 본문 제목은 늦게 채워짐
    const loading = makePage('@undefined/undefined / X', '<div data-testid="primaryColumn"><h2></h2></div>');
    const cache = makeCache();
    const info = {};
    assertEqual(getListNameFromPage(loading, mainUrl, null, cache, info), '리스트 (123)');
    assertEqual(info.reliable, false);
    assertDeepEqual(cache.store, {});
    assertEqual(getListNameFromPage(loading, mainUrl, null, makeCache({ ag_list_name_123: 'undefined' })), '리스트 (123)', '예전에 캐시에 적힌 값도 쓰지 않음');

    const loaded = makePage('@owner/테크 뉴스 / X', '<div data-testid="primaryColumn"><h2>테크 뉴스</h2></div>');
    assertEqual(getListNameFromPage(loaded, mainUrl, null, cache), '테크 뉴스');
  });

  it('이름을 찾지 못하면 "리스트 (ID)" 임시 이름을 쓰고, 임시 이름은 캐시에 적지 않음', () => {
    const page = makePage('내 홈 타임라인', '<main><h2>내 홈 타임라인</h2></main><div role="dialog"><h2>리스트 멤버</h2></div>');
    const cache = makeCache();
    assertEqual(getListNameFromPage(page, membersUrl, getMemberListDialog(page), cache), '리스트 (123)');
    assertDeepEqual(cache.store, {});
    assertEqual(getListNameFromPage(page, null, getMemberListDialog(page), cache), 'Unknown List');
  });

  it('멤버 창의 제목이 실제 이름이면 그 이름을 씀', () => {
    const page = makePage('', '<div role="dialog"><h2>테크 뉴스</h2><div data-testid="UserCell"></div></div>');
    assertEqual(getListNameFromPage(page, membersUrl, getMemberListDialog(page)), '테크 뉴스');
  });

  it('본문 제목이 없으면 브라우저 탭 제목에서 읽음 ("AI - 연구자" 처럼 - 가 있는 이름 보존)', () => {
    const page = makePage('AI - 연구자', '<main></main>');
    assertEqual(getListNameFromPage(page, mainUrl, null), 'AI - 연구자');
  });

  it('상단 바에서 읽은 이름은 확실하지 않으므로 캐시에 적지 않음', () => {
    const page = makePage('', '<header role="banner"><span>뒤로</span><span>@me</span><span>테크 뉴스</span></header>');
    const cache = makeCache();
    assertEqual(getListNameFromPage(page, mainUrl, null, cache), '테크 뉴스');
    assertDeepEqual(cache.store, {});
  });

  it('info.reliable: 본문 제목에서 읽은 실제 이름만 true (그 뒤에 이름이 바뀌었을 수 있는 캐시 · 임시 이름 · 상단 바 글자는 false)', () => {
    const fromHeading = {};
    getListNameFromPage(makePage('X', '<main><h2>테크 뉴스</h2></main>'), mainUrl, null, null, fromHeading);
    assertEqual(fromHeading.reliable, true);

    const modal = makePage('내 홈 타임라인', '<main><h2>내 홈 타임라인</h2></main><div role="dialog"><h2>리스트 멤버</h2></div>');
    const fromCache = {};
    assertEqual(getListNameFromPage(modal, membersUrl, getMemberListDialog(modal), makeCache({ ag_list_name_123: '테크 뉴스' }), fromCache), '테크 뉴스');
    assertEqual(fromCache.reliable, false);

    const fallback = {};
    assertEqual(getListNameFromPage(modal, membersUrl, getMemberListDialog(modal), makeCache(), fallback), '리스트 (123)');
    assertEqual(fallback.reliable, false);

    const fromTopBar = {};
    const topBar = makePage('', '<header role="banner"><span>뒤로</span><span>테크 뉴스</span></header>');
    assertEqual(getListNameFromPage(topBar, mainUrl, null, null, fromTopBar), '테크 뉴스');
    assertEqual(fromTopBar.reliable, false);
  });
});

describe('팔로우 추천 차단 및 모달 창 격리 (isExcludedUserCell)', () => {
  const sandbox = document.getElementById('sandbox');

  it('모달 창(dialog) 내부의 정상 멤버 셀은 포함(false) 판정', () => {
    sandbox.innerHTML = `
      <div role="dialog">
        <div data-testid="UserCell" id="cell-inside-dialog">
          <a href="/member_user">@member_user</a>
        </div>
      </div>
    `;
    const dialog = sandbox.querySelector('div[role="dialog"]');
    const cell = sandbox.querySelector('#cell-inside-dialog');
    assertEqual(isExcludedUserCell(cell, dialog), false);
  });

  it('모달 창이 열렸을 때, 창 뒤쪽 배경의 유저 셀은 100% 차단(true) 판정', () => {
    sandbox.innerHTML = `
      <div id="background-page">
        <div data-testid="UserCell" id="cell-behind-dialog">
          <a href="/recommended_user">@recommended_user</a>
        </div>
      </div>
      <div role="dialog">
        <h2>멤버 목록</h2>
      </div>
    `;
    const dialog = sandbox.querySelector('div[role="dialog"]');
    const cell = sandbox.querySelector('#cell-behind-dialog');
    assertEqual(isExcludedUserCell(cell, dialog), true);
  });

  it('사이드바(sidebarColumn, aside) 내부의 팔로우 추천 셀 차단 판정', () => {
    sandbox.innerHTML = `
      <div data-testid="sidebarColumn">
        <aside>
          <div data-testid="UserCell" id="cell-in-sidebar">
            <a href="/sidebar_reco">@sidebar_reco</a>
          </div>
        </aside>
      </div>
    `;
    const cell = sandbox.querySelector('#cell-in-sidebar');
    assertEqual(isExcludedUserCell(cell, null), true);
  });

  it('aria-label="팔로우 추천" 컨테이너 내부 셀 차단 판정', () => {
    sandbox.innerHTML = `
      <div aria-label="팔로우 추천">
        <div data-testid="UserCell" id="cell-reco-label">
          <a href="/who_to_follow">@who_to_follow</a>
        </div>
      </div>
    `;
    const cell = sandbox.querySelector('#cell-reco-label');
    assertEqual(isExcludedUserCell(cell, null), true);
  });

  it('모달 내부라도 "추천" 탭 활성화 시 셀 차단 판정', () => {
    sandbox.innerHTML = `
      <div role="dialog">
        <div role="tab" aria-selected="true">추천</div>
        <div data-testid="UserCell" id="cell-reco-tab">
          <a href="/suggested_user">@suggested_user</a>
        </div>
      </div>
    `;
    const dialog = sandbox.querySelector('div[role="dialog"]');
    const cell = sandbox.querySelector('#cell-reco-tab');
    assertEqual(isExcludedUserCell(cell, dialog), true);
  });
});

describe('추천 계정 필터 범위 축소 (isExcludedUserCell)', () => {
  const sandbox = document.getElementById('sandbox');

  it('목록 아래쪽에 "팔로우 추천" 제목이 있어도 그 위의 멤버는 수집하고, 아래 셀만 제외', () => {
    sandbox.innerHTML = `
      <div data-testid="primaryColumn"><section><div id="list">
        <div data-testid="cellInnerDiv"><div data-testid="UserCell"><a href="/alice">Alice</a></div></div>
        <div data-testid="cellInnerDiv"><div data-testid="UserCell"><a href="/bob">Bob</a></div></div>
        <div data-testid="cellInnerDiv"><h2>팔로우 추천</h2></div>
        <div data-testid="cellInnerDiv"><div data-testid="UserCell"><a href="/carol">Carol</a></div></div>
      </div></section></div>`;
    assertDeepEqual(extractMembersFromContainer(sandbox.querySelector('#list'), null), ['@alice', '@bob']);
  });

  it('aria-label 에 "Connect"/"추천"이 일부 포함된 것만으로는 제외하지 않음 (전체 일치)', () => {
    sandbox.innerHTML = `
      <div aria-label="타임라인: Connected 친구들" id="c1">
        <div data-testid="cellInnerDiv"><div data-testid="UserCell"><a href="/dave">Dave</a></div></div>
      </div>
      <div aria-label="타임라인: 추천 작가 모음" id="c2">
        <div data-testid="cellInnerDiv"><div data-testid="UserCell"><a href="/erin">Erin</a></div></div>
      </div>`;
    assertDeepEqual(extractMembersFromContainer(sandbox.querySelector('#c1'), null), ['@dave']);
    assertDeepEqual(extractMembersFromContainer(sandbox.querySelector('#c2'), null), ['@erin']);
  });

  it('"타임라인: 팔로우 추천" 처럼 접두사가 붙은 추천 영역 표기는 계속 제외', () => {
    sandbox.innerHTML = `
      <div aria-label="타임라인: 팔로우 추천" id="c3">
        <div data-testid="UserCell"><a href="/reco">Reco</a></div>
      </div>`;
    assertDeepEqual(extractMembersFromContainer(sandbox.querySelector('#c3'), null), []);
  });

  it('리스트 헤더 이름("추천 작가")이 앞에 있어도 멤버를 제외하지 않음', () => {
    sandbox.innerHTML = `
      <div id="list2">
        <div data-testid="cellInnerDiv"><h2>추천 작가</h2></div>
        <div data-testid="cellInnerDiv"><div data-testid="UserCell"><a href="/frank">Frank</a></div></div>
      </div>`;
    assertDeepEqual(extractMembersFromContainer(sandbox.querySelector('#list2'), null), ['@frank']);
  });
});

describe('순수 멤버 유저 추출 (extractMembersFromContainer)', () => {
  const sandbox = document.getElementById('sandbox');

  it('멤버 모달 창 내부의 실제 멤버들만 정확히 추출 (배경 추천 계정 배제)', () => {
    sandbox.innerHTML = `
      <div id="background-page">
        <div data-testid="UserCell"><a href="/fake_reco_user">@fake_reco_user</a></div>
      </div>
      <div role="dialog" id="active-dialog">
        <div role="tab" aria-selected="true">구성원</div>
        <div data-testid="UserCell"><a href="/real_member1">@real_member1</a></div>
        <div data-testid="UserCell"><a href="/real_member2">@real_member2</a></div>
      </div>
    `;
    const dialog = sandbox.querySelector('#active-dialog');
    const members = extractMembersFromContainer(dialog, dialog);
    assertDeepEqual(members, ['@real_member1', '@real_member2']);
  });

  it('시스템 예약어 링크(home, explore 등)는 멤버에서 제외', () => {
    sandbox.innerHTML = `
      <div data-testid="primaryColumn" id="members-page">
        <div data-testid="UserCell"><a href="/home">Home</a></div>
        <div data-testid="UserCell"><a href="/valid_user">@valid_user</a></div>
      </div>
    `;
    const container = sandbox.querySelector('#members-page');
    const members = extractMembersFromContainer(container, null);
    assertDeepEqual(members, ['@valid_user']);
  });
});

describe('수집 결과 서명 (buildScrapeSignature)', () => {
  it('buildScrapeSignature가 멤버 순서와 대소문자에 무관하게 동일한 시그니처 생성', () => {
    const sig1 = buildScrapeSignature('테크', ['@Bob', '@alice']);
    const sig2 = buildScrapeSignature('테크', ['@ALICE', '@bob']);
    assertEqual(sig1, sig2);
  });
});

describe('멤버 목록을 맨 위부터 이어서 봤는지 (trackMemberListProgress)', () => {
  it('맨 위에서 시작해 겹치는 구간으로 이어지면 true 를 유지', () => {
    const progress = {};
    assertEqual(trackMemberListProgress(progress, ['@a', '@b', '@c'], true), true);
    assertEqual(trackMemberListProgress(progress, ['@C', '@d', '@e'], false), true, '대소문자 무시하고 @c 가 겹침');
    assertEqual(trackMemberListProgress(progress, ['@e', '@f'], false), true);
  });

  it('맨 위를 본 적이 없으면 false', () => {
    const progress = {};
    assertEqual(trackMemberListProgress(progress, ['@c', '@d'], false), false);
    assertEqual(trackMemberListProgress(progress, ['@d', '@e'], false), false);
  });

  it('겹치는 멤버 없이 건너뛰면 false 가 되고, 맨 위로 돌아가면 다시 true', () => {
    const progress = {};
    trackMemberListProgress(progress, ['@a', '@b'], true);
    assertEqual(trackMemberListProgress(progress, ['@x', '@y'], false), false, '사이에 놓친 멤버가 있을 수 있음');
    assertEqual(trackMemberListProgress(progress, ['@y', '@z'], false), false, '한 번 끊기면 이어 봐도 false');
    assertEqual(trackMemberListProgress(progress, ['@a', '@b'], true), true);
    assertEqual(trackMemberListProgress(progress, ['@b', '@c'], false), true);
  });

  it('새 화면: 읽지 못한 줄 번호가 있으면 false, 그 줄을 읽으면 true. 맨 위에서 다시 시작하면 예전 번호는 버림', () => {
    const progress = {};
    const rows = (read, last) => ({ read, last });
    assertEqual(trackMemberListProgress(progress, ['@a', '@b'], true, rows([0, 1], 1)), true);
    assertEqual(trackMemberListProgress(progress, ['@a', '@e'], true, rows([0, 4], 4)), false, '맨 윗줄이 남은 채 2~3번을 건너뜀');
    assertEqual(trackMemberListProgress(progress, ['@c', '@d', '@e'], false, rows([2, 3, 4], 4)), true, '건너뛴 줄을 읽음');
    assertEqual(trackMemberListProgress(progress, ['@e'], false, rows([4], 5)), false, '그려졌지만 사람을 읽지 못한 줄');

    trackMemberListProgress(progress, ['@x'], false, rows([9], 9));
    assertEqual(trackMemberListProgress(progress, ['@a', '@c'], true, rows([0, 2], 2)), false, '예전에 읽은 1번은 세지 않음');
  });
});

describe('그려진 멤버 구간이 목록의 맨 위/맨 끝인지 (readMemberListWindow, getCellOffsetY, getVisibleBounds)', () => {
  // 실제 크기를 재야 하므로 숨겨진 #sandbox 대신 화면에 보이는 임시 영역을 씀 (높이 200px 짜리 스크롤 영역)
  function withHost(html, run) {
    const host = document.createElement('div');
    host.style.cssText = 'position: fixed; top: 0; left: 0; width: 300px; height: 200px; overflow-y: auto; background: #fff;';
    host.innerHTML = html;
    document.body.appendChild(host);
    try {
      run(host);
    } finally {
      host.remove();
    }
  }
  const row = (y, inner) => `<div data-testid="cellInnerDiv" style="transform: translateY(${y}px); position: absolute; width: 100%; height: 50px;">${inner}</div>`;
  const member = handle => `<div data-testid="UserCell"><a href="/${handle}">@${handle}</a></div>`;
  const virtualList = (minHeight, rows) => `<div data-testid="primaryColumn"><div style="position: relative; min-height: ${minHeight}px;">${rows}</div></div>`;
  const read = host => readMemberListWindow(host.querySelector('[data-testid="primaryColumn"]'), null);

  it('getCellOffsetY 는 translateY 값을 읽고, 없으면 null', () => {
    const el = document.createElement('div');
    assertEqual(getCellOffsetY(el), null);
    el.style.transform = 'translateY(144.5px)';
    assertEqual(getCellOffsetY(el), 144.5);
    assertEqual(getCellOffsetY(null), null);
  });

  it('getVisibleBounds 는 넘치는 부분을 가리는 부모의 범위로 잘라냄', () => {
    withHost('<div style="height: 1000px;"><p id="target">x</p></div>', (host) => {
      const bounds = getVisibleBounds(host.querySelector('#target'));
      assertEqual(bounds.top, 0);
      assertEqual(bounds.bottom, 200);
    });
  });

  it('getVisibleBounds 는 html·body 의 overflow 로는 자르지 않음 (X 의 좁은 창처럼 창 전체가 스크롤되는 화면)', () => {
    const root = document.documentElement;
    const before = { overflowY: root.style.overflowY, height: root.style.height, scrollY: window.scrollY };
    const spacer = document.createElement('div');
    spacer.style.height = (window.innerHeight + 2000) + 'px';
    const target = document.createElement('p');
    spacer.appendChild(target);
    document.body.appendChild(spacer);
    // X 와 같은 조건: html 은 창 높이만큼이고(height: 100%) 내용이 그 밖으로 넘침
    root.style.overflowY = 'scroll';
    root.style.height = '100%';
    window.scrollTo(0, document.documentElement.scrollHeight);
    try {
      assertEqual(window.scrollY > 0, true, '창이 스크롤된 상태');
      const bounds = getVisibleBounds(target);
      assertEqual(bounds.top, 0);
      assertEqual(bounds.bottom, window.innerHeight, '스크롤해도 보이는 범위는 창 전체');
    } finally {
      root.style.overflowY = before.overflowY;
      root.style.height = before.height;
      spacer.remove();
      window.scrollTo(0, before.scrollY);
    }
  });

  it('가상 스크롤: 첫 줄이 translateY 0 이면 맨 위, 마지막 줄이 전체 높이에 닿으면 끝', () => {
    // 화면(200px)보다 길게 그려진 구간: 마지막 줄의 아래쪽이 화면 밖
    withHost(virtualList(1000, [0, 50, 100, 150, 200].map((y, i) => row(y, member('top' + i))).join('')), (host) => {
      assertDeepEqual(read(host), { atTop: true, atEnd: false });
    });
    withHost(virtualList(1000, row(400, member('h')) + row(450, member('i'))), (host) => {
      assertDeepEqual(read(host), { atTop: false, atEnd: false });
    });
    withHost(virtualList(1000, row(900, member('y')) + row(950, member('z'))), (host) => {
      assertDeepEqual(read(host), { atTop: false, atEnd: true });
    });
    withHost(virtualList(100, row(0, member('a')) + row(50, member('b'))), (host) => {
      assertDeepEqual(read(host), { atTop: true, atEnd: true }, '짧은 목록은 맨 위이면서 끝');
    });
  });

  it('전체 높이(min-height)에 못 미쳐도, 마지막 줄 아래가 화면에 비어 보이면 끝으로 봄 (아래에 줄이 더 있다면 그려졌을 것)', () => {
    withHost(virtualList(1000, row(0, member('a')) + row(50, member('b'))), (host) => {
      assertDeepEqual(read(host), { atTop: true, atEnd: true });
    });
  });

  it('더 불러오는 중(progressbar)이거나 마지막 멤버 뒤에 버튼([다시 시도] 등)이 있으면 끝이 아님', () => {
    withHost(virtualList(150, row(0, member('a')) + row(50, member('b')) + row(100, '<div role="progressbar"></div>')), (host) => {
      assertEqual(read(host).atEnd, false);
    });
    withHost(virtualList(150, row(0, member('a')) + row(50, member('b')) + row(100, '<button type="button">다시 시도</button>')), (host) => {
      assertEqual(read(host).atEnd, false);
    });
  });

  it('마지막 멤버 뒤의 추천 블록(제목 + 추천 계정)은 끝 판단을 막지 않음', () => {
    const rows = row(0, member('a')) + row(50, '<h2 role="heading">팔로우 추천</h2>') +
      row(100, '<button data-testid="UserCell" type="button"><a href="/reco">@reco</a></button>');
    withHost(virtualList(150, rows), (host) => {
      assertDeepEqual(read(host), { atTop: true, atEnd: true });
    });
  });

  it('translateY 를 쓰지 않는 구조: 첫 줄의 위쪽·마지막 줄의 아래쪽이 화면에 보이는지로 판단', () => {
    const plain = (count) => {
      let cells = '';
      for (let i = 0; i < count; i++) cells += `<div data-testid="UserCell" style="height: 50px;"><a href="/user${i}">@user${i}</a></div>`;
      return `<div data-testid="primaryColumn"><div>${cells}</div></div>`;
    };
    withHost(plain(3), (host) => {
      assertDeepEqual(read(host), { atTop: true, atEnd: true }, '목록 전체가 보임');
    });
    withHost(plain(10), (host) => {
      assertDeepEqual(read(host), { atTop: true, atEnd: false }, '아래가 잘려 있음');
      host.scrollTop = host.scrollHeight;
      assertDeepEqual(read(host), { atTop: false, atEnd: true }, '끝까지 스크롤');
    });
  });

  it('멤버가 없거나 멤버가 여러 목록에 흩어져 있으면 판단하지 않음 (둘 다 false)', () => {
    withHost('<div data-testid="primaryColumn"><p>비어 있음</p></div>', (host) => {
      assertDeepEqual(read(host), { atTop: false, atEnd: false });
    });
    withHost(`<div data-testid="primaryColumn"><div>${member('a')}</div><div>${member('b')}</div></div>`, (host) => {
      assertDeepEqual(read(host), { atTop: false, atEnd: false });
    });
    assertDeepEqual(readMemberListWindow(null, null), { atTop: false, atEnd: false });
  });
});

describe('[끝까지 스캔] 자동 스크롤 (findMemberListScroller · getAutoScanStep · nextAutoScanStep)', () => {
  const member = handle => `<div data-testid="cellInnerDiv"><div data-testid="UserCell" style="height: 60px;"><a href="/${handle}">@${handle}</a></div></div>`;
  function withSandbox(html, run) {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    try {
      run(host);
    } finally {
      host.remove();
    }
  }

  it('findMemberListScroller: 멤버 창처럼 넘쳐서 스크롤되는 부모가 있으면 그 상자, 없으면 페이지', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map(member).join('');
    withSandbox(`<div role="dialog" id="dlg"><div id="box" style="height: 100px; overflow-y: auto;"><div id="list">${rows}</div></div></div>`, (host) => {
      const dialog = host.querySelector('#dlg');
      assertEqual(findMemberListScroller(dialog, dialog), host.querySelector('#box'));
    });
    withSandbox(`<div data-testid="primaryColumn"><div style="overflow-y: auto;">${rows}</div></div>`, (host) => {
      // overflow 가 auto 여도 넘치지 않으면 스크롤 상자가 아님 → 페이지
      assertEqual(findMemberListScroller(host.querySelector('[data-testid="primaryColumn"]'), null), document.scrollingElement);
    });
  });

  it('findMemberListScroller: 사이드바 추천 계정만 있거나 멤버가 없으면 null', () => {
    withSandbox('<div id="c"><aside><div data-testid="UserCell"><a href="/reco">@reco</a></div></aside></div>', (host) => {
      assertEqual(findMemberListScroller(host.querySelector('#c'), null), null);
    });
    assertEqual(findMemberListScroller(null, null), null);
  });

  it('getAutoScanStep: 보이는 높이의 60% (최소 120px)', () => {
    assertEqual(getAutoScanStep(1000), 600);
    assertEqual(getAutoScanStep(100), 120);
    assertEqual(getAutoScanStep(undefined), 120);
  });

  const view = (overrides) => Object.assign(
    { atEnd: false, fromTop: true, seenCount: 10, scrollTop: 0, scrollHeight: 3000, clientHeight: 700 }, overrides);

  it('nextAutoScanStep: 아래가 남아 있으면 scroll, 맨 아래에서 불러오는 중이면 wait', () => {
    const scan = {};
    assertEqual(nextAutoScanStep(scan, view(), 0), 'scroll');
    assertEqual(nextAutoScanStep(scan, view({ scrollTop: 2300, seenCount: 30 }), 700), 'wait', '스크롤할 곳이 없음 (다음 쪽을 기다림)');
    assertEqual(nextAutoScanStep(scan, view({ scrollTop: 2300, seenCount: 40, scrollHeight: 4000 }), 1400), 'scroll', '다음 쪽이 불러와짐');
  });

  it('nextAutoScanStep: 목록 끝에 닿은 상태가 settleMs 동안 그대로면 done, 그 사이 멤버가 늘면 다시 기다림', () => {
    const scan = {};
    const opts = { settleMs: 2500 };
    assertEqual(nextAutoScanStep(scan, view({ atEnd: true, seenCount: 50 }), 1000, opts), 'wait');
    assertEqual(nextAutoScanStep(scan, view({ atEnd: true, seenCount: 50 }), 3000, opts), 'wait', '아직 2.5초가 지나지 않음');
    assertEqual(nextAutoScanStep(scan, view({ atEnd: true, seenCount: 51 }), 3600, opts), 'wait', '멤버가 늘어 처음부터 다시 기다림');
    assertEqual(nextAutoScanStep(scan, view({ atEnd: true, seenCount: 51 }), 5000, opts), 'wait');
    assertEqual(nextAutoScanStep(scan, view({ atEnd: true, seenCount: 51 }), 6100, opts), 'done');
  });

  it('nextAutoScanStep: 끝에 닿았다가 다시 불러오기 시작하면 끝 판단을 취소', () => {
    const scan = {};
    assertEqual(nextAutoScanStep(scan, view({ atEnd: true }), 0), 'wait');
    assertEqual(nextAutoScanStep(scan, view({ atEnd: false, scrollTop: 2300 }), 2000), 'wait');
    assertEqual(nextAutoScanStep(scan, view({ atEnd: true }), 3000), 'wait', '끝 상태를 다시 처음부터 기다림');
    assertEqual(scan.endSince, 3000);
  });

  it('nextAutoScanStep: 이어서 읽지 못하면 restart, maxRestarts 번 넘으면 incomplete', () => {
    const scan = {};
    const opts = { maxRestarts: 2 };
    assertEqual(nextAutoScanStep(scan, view({ fromTop: false }), 0, opts), 'restart');
    assertEqual(nextAutoScanStep(scan, view({ fromTop: true }), 500, opts), 'scroll', '맨 위로 돌아가 다시 이어 읽음');
    assertEqual(nextAutoScanStep(scan, view({ fromTop: false }), 1000, opts), 'restart');
    assertEqual(nextAutoScanStep(scan, view({ fromTop: false }), 1500, opts), 'incomplete');
  });

  it('nextAutoScanStep: stuckMs 동안 멤버·높이·스크롤 위치가 그대로면 stuck', () => {
    const scan = {};
    const opts = { stuckMs: 15000 };
    const bottom = view({ scrollTop: 2300 });
    assertEqual(nextAutoScanStep(scan, bottom, 0, opts), 'wait');
    assertEqual(nextAutoScanStep(scan, bottom, 14000, opts), 'wait');
    assertEqual(nextAutoScanStep(scan, bottom, 15000, opts), 'stuck');
    // 스크롤해도 위치가 바뀌지 않는 경우도 같음
    const scan2 = {};
    assertEqual(nextAutoScanStep(scan2, view(), 0, opts), 'scroll');
    assertEqual(nextAutoScanStep(scan2, view(), 15000, opts), 'stuck');
  });
});

// 새 X 화면(2026-12): data-testid 가 없고, 사용자 줄은 li[data-index] > [role="link"][data-navigation-stop][data-href]
describe('새 X 화면의 리스트 읽기 (2026-12 구조)', () => {
  const sandbox = document.getElementById('sandbox');
  const ROW = 50;
  const userRow = (handle, index, button) => `<li data-index="${index}" style="position: absolute; width: 100%; height: ${ROW}px; transform: translateY(${index * ROW}px);">` +
    `<div role="link" data-navigation-stop data-href="/${handle}"><span>${handle}</span><span dir="ltr">@${handle}</span>${button || ''}<a href="/bio_mention">@bio_mention</a></div></li>`;
  const remove = '<button type="button" aria-pressed="true">삭제</button>';
  const add = '<button type="button" aria-pressed="false">추가</button>';
  const userList = (rows, height) => `<ul style="position: relative; height: ${height === undefined ? rows.length * ROW : height}px;">${rows.join('')}</ul>`;
  const manageDialog = (rows, activeTab) => `<div role="dialog" id="dlg"><h2>내 리스트에 추가하기</h2>` +
    `<button role="tab" aria-selected="${activeTab !== 'suggested'}"><span>멤버 (22)</span><span>멤버 (22)</span></button>` +
    `<button role="tab" aria-selected="${activeTab === 'suggested'}"><span>추천됨</span><span>추천됨</span></button>${userList(rows)}</div>`;

  function makePage(title, bodyHtml) {
    const page = document.implementation.createHTMLDocument(title);
    page.body.innerHTML = `<div data-app-frame>${bodyHtml}</div>`;
    return page;
  }
  const LIST_MAIN = '<div data-top-chrome><h2>테크 뉴스</h2></div><main><h1>테크 뉴스</h1>' +
    '<a href="/i/lists/123/members/suggested">회원 22명</a><a href="/i/lists/123/subscribers">팔로워 2명</a><h2>타임라인</h2></main>';

  it('getTabName: 두 번 들어 있는 글자와 멤버 수를 떼고 이름만', () => {
    const tab = (text) => { const el = document.createElement('div'); el.textContent = text; return getTabName(el); };
    assertEqual(tab('멤버 (22)멤버 (22)'), '멤버');
    assertEqual(tab('Members (1,234)'), 'Members');
    assertEqual(tab('추천됨추천됨'), '추천됨');
    assertEqual(tab('구성원'), '구성원');
    assertEqual(tab(''), '');
  });

  it('findUserCells · extractMembersFromContainer: 줄의 data-href 로 멤버를 읽고, 소개 글의 링크 · 트윗 · 사이드바는 제외', () => {
    sandbox.innerHTML = `<main id="m">${userList([userRow('alice', 0), userRow('Bob_01', 1),
      '<li data-index="2"><div role="link" data-navigation-stop data-href="/alice/status/1"></div></li>',
      '<li data-index="3"><div role="link" data-navigation-stop data-href="/settings"></div></li>'])}
      <aside><ul>${userRow('sidebar', 0)}</ul></aside></main>`;
    const main = sandbox.querySelector('#m');
    assertEqual(findUserCells(main).length, 3, 'alice, Bob_01, 사이드바');
    assertDeepEqual(extractMembersFromContainer(main, null), ['@alice', '@Bob_01']);
    assertDeepEqual(findUserCells(null), []);
  });

  it('본문 안의 "팔로우 추천" 구간(제목이 목록 밖에 있음)은 제외', () => {
    sandbox.innerHTML = `<main id="m"><section><h2>타임라인</h2>${userList([userRow('alice', 0)])}</section>
      <section><h2>팔로우 추천</h2>${userList([userRow('reco', 0)])}</section></main>`;
    assertDeepEqual(extractMembersFromContainer(sandbox.querySelector('#m'), null), ['@alice']);
  });

  it('관리 창: 제목이 "내 리스트에 추가하기" 여도 멤버 창으로 보고, [추가] 버튼이 있는 줄(추천 · 방금 뺀 사람)은 멤버가 아님', () => {
    sandbox.innerHTML = manageDialog([userRow('alice', 0, remove), userRow('just_removed', 1, add), userRow('bob', 2, remove)]);
    const dialog = getMemberListDialog(sandbox);
    assertEqual(dialog && dialog.id, 'dlg');
    assertDeepEqual(extractMembersFromContainer(dialog, dialog), ['@alice', '@bob']);
    assertDeepEqual(getNonMemberHandles(dialog), ['@just_removed']);
    assertDeepEqual(getNonMemberHandles(null), []);
    assertEqual(getScrapeBlockReason(parseListUrl('/i/lists/123/members/suggested'), dialog, dialog, false), null);

    sandbox.innerHTML = manageDialog([userRow('reco', 0, add)], 'suggested');
    const suggested = getMemberListDialog(sandbox);
    assertEqual(getScrapeBlockReason(parseListUrl('/i/lists/123/members/suggested'), suggested, suggested, true), 'err.suggestedTab');
    assertDeepEqual(extractMembersFromContainer(suggested, suggested), []);
  });

  it('isNewMemberDialog: 사용자 줄이 있어도 [추가]/[삭제] 버튼이나 멤버 탭이 없으면 멤버 창이 아님 (공유 창 등)', () => {
    sandbox.innerHTML = `<div role="dialog"><h2>공유하기</h2>${userList([userRow('friend', 0)])}</div>`;
    assertEqual(getMemberListDialog(sandbox), null);
  });

  it('리스트 이름: 본문이 이 리스트의 첫 화면일 때만 제목에서 읽고, 탭 제목 · 창 제목 · "타임라인" 은 이름으로 쓰지 않음', () => {
    const info = {};
    const main = makePage('X에서 @owner/테크 뉴스', LIST_MAIN);
    assertEqual(isNewLayout(main), true);
    assertEqual(getListNameFromPage(main, parseListUrl('/i/lists/123'), null, null, info), '테크 뉴스');
    assertEqual(info.reliable, true);

    const staleTopBar = makePage('X', LIST_MAIN.replace('<h2>테크 뉴스</h2>', '<h2>게시물</h2>'));
    assertEqual(getListNameFromPage(staleTopBar, parseListUrl('/i/lists/123'), null), '테크 뉴스', '상단 바에 이전 화면의 제목이 남아 있어도 본문 제목을 씀');
    for (const title of ['Home', '']) {
      const unusable = makePage('X', LIST_MAIN.replace('<h2>테크 뉴스</h2>', '<h2>게시물</h2>').replace('<h1>테크 뉴스</h1>', `<h1>${title}</h1>`));
      assertEqual(getListNameFromPage(unusable, parseListUrl('/i/lists/123'), null, null, info), '리스트 (123)', '본문 제목을 이름으로 쓸 수 없으면 상단 바의 제목도 쓰지 않음');
      assertEqual(info.reliable, false);
    }

    // 주소는 다른 리스트로 바뀌었는데 이전 리스트의 화면이 남아 있는 순간
    assertEqual(getListNameFromPage(main, parseListUrl('/i/lists/999'), null, null, info), '리스트 (999)');
    assertEqual(info.reliable, false);

    // 멤버 화면에는 리스트 이름이 없음 → 캐시, 없으면 임시 이름
    const members = makePage('리스트 멤버 / X', '<div data-top-chrome><h2>리스트 멤버</h2></div><main><h2>타임라인</h2></main>');
    const membersUrl = parseListUrl('/i/lists/123/members');
    assertEqual(getListNameFromPage(members, membersUrl, null), '리스트 (123)');
    assertEqual(getListNameFromPage(members, membersUrl, null, { get: () => '테크 뉴스', set: () => {} }), '테크 뉴스');

    // 관리 창은 뒤의 리스트 첫 화면에서 읽음
    const manage = makePage('X에서 @owner/테크 뉴스', LIST_MAIN + manageDialog([userRow('alice', 0, remove)]));
    assertEqual(getListNameFromPage(manage, parseListUrl('/i/lists/123/members/suggested'), getMemberListDialog(manage)), '테크 뉴스');

    // 관리 창 주소로 바로 들어와 뒤가 다른 화면이면 창 제목("내 리스트에 추가하기")이 아니라 임시 이름, 믿을 수 없는 이름으로 표시
    const direct = makePage('홈 / X', `<main><h2>타임라인</h2></main>${manageDialog([userRow('alice', 0, remove)])}`);
    assertEqual(getListNameFromPage(direct, parseListUrl('/i/lists/123/members/suggested'), getMemberListDialog(direct), null, info), '리스트 (123)');
    assertEqual(info.reliable, false);
  });

  it('readMemberListWindow: 불러온 줄의 끝에 닿아도 ul 뒤에 "불러오는 중"이나 [다시 시도]가 있으면 끝이 아님', () => {
    const host = document.createElement('div');
    host.style.cssText = 'position: fixed; top: 0; left: 0; width: 300px; height: 200px; overflow-y: auto; background: #fff;';
    document.body.appendChild(host);
    const readAll = (html) => { host.innerHTML = `<main>${html}</main>`; return readMemberListWindow(host.querySelector('main'), null); };
    const read = (html) => { const { atTop, atEnd } = readAll(html); return { atTop, atEnd }; };
    const rows = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => userRow('user' + (from + i), from + i));
    try {
      assertDeepEqual(read(userList(rows(0, 1))), { atTop: true, atEnd: true }, '짧은 목록은 맨 위이면서 끝');
      assertDeepEqual(read(userList(rows(0, 1)) + '<div role="status" aria-label="불러오는 중" style="height: 52px;"></div>'), { atTop: true, atEnd: false });
      assertDeepEqual(read(userList(rows(0, 1)) + '<div role="status" aria-label="불러오는 중"></div>'), { atTop: true, atEnd: false }, '크기가 없어도');
      assertDeepEqual(read(userList(rows(0, 1)) + '<div><button type="button">다시 시도</button></div>'), { atTop: true, atEnd: false });
      assertDeepEqual(read(userList(rows(0, 1)) + '<div></div>'), { atTop: true, atEnd: true }, '빈 요소는 무시');
      assertDeepEqual(read(userList(rows(0, 1), 1000)), { atTop: true, atEnd: false }, '불러온 줄이 아래에 더 있음');
      assertDeepEqual(read(userList(rows(0, 5))), { atTop: true, atEnd: false }, '마지막 줄이 화면 밖 (더 불러오기 전일 수 있음)');
      assertDeepEqual(read(userList(rows(3, 4), 1000)), { atTop: false, atEnd: false });

      const empty = index => `<li data-index="${index}" style="position: absolute; transform: translateY(${index * ROW}px);"></li>`;
      assertDeepEqual(read(userList([...rows(0, 1), empty(2)], 2 * ROW)), { atTop: true, atEnd: true }, '맨 뒤의 빈 줄(볼 수 없는 계정)은 건너뜀');
      assertDeepEqual(read(userList([...rows(0, 1), empty(2)], 1000)), { atTop: true, atEnd: false });
      assertDeepEqual(read(userList([rows(1, 1)[0], rows(0, 0)[0]], 2 * ROW)), { atTop: true, atEnd: true }, '줄의 순서는 data-index 로');

      // 불러온 줄이 20의 배수면 다음 쪽이 늦게 올 수도 있음
      const tail = userList(rows(16, 19), 20 * ROW).replace('position: relative;', `position: relative; margin-top: ${-16 * ROW}px;`);
      assertDeepEqual(readAll(tail), { atTop: false, atEnd: true, fullPages: true, rows: { read: [16, 17, 18, 19], last: 19 } });
      assertEqual(readAll(userList(rows(0, 1))).fullPages, false);

      // 줄 번호: 높이 없는 빈 줄은 읽은 것으로, 자리를 차지하는 빈 줄 · 사람을 읽지 못한 줄 · 빠진 줄은 읽지 못한 것으로
      const emptyAt = (index, y) => empty(index).replace(/translateY\([^)]*\)/, `translateY(${y}px)`);
      const unreadable = index => `<li data-index="${index}" style="position: absolute; height: ${ROW}px; transform: translateY(${index * ROW}px);"><div>불러오는 중</div></li>`;
      assertDeepEqual(readAll(userList([rows(0, 0)[0], emptyAt(1, 2 * ROW), unreadable(2), rows(4, 4)[0]], 5 * ROW)).rows, { read: [0, 1, 4], last: 4 });
      assertDeepEqual(readAll(userList([rows(0, 0)[0], empty(1), rows(2, 2)[0]], 3 * ROW)).rows, { read: [0, 2], last: 2 });
      assertDeepEqual(readAll(userList([rows(0, 0)[0], empty(1)], ROW)).rows, { read: [0, 1], last: 1 }, '맨 뒤의 높이 없는 빈 줄');
      assertDeepEqual(readAll(userList([rows(0, 0)[0], empty(1)], 2 * ROW)).rows, { read: [0], last: 1 }, '맨 뒤의 자리를 차지하는 빈 줄');
      const withoutOffset = rows(1, 1)[0].replace(/transform: translateY\([^)]*\);?/, `top: ${ROW}px;`);
      assertDeepEqual(readAll(userList([empty(0), withoutOffset], 2 * ROW)).rows, { read: [1], last: 1 }, '다음 줄의 위치를 읽을 수 없으면 빈 줄을 읽은 것으로 치지 않음');
    } finally {
      host.remove();
    }
  });
});
