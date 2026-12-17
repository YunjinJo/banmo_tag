// tests/unit/health.test.js — extension/shared/health.js 단위 테스트
// tests/test-runner.html 이 불러옵니다 (describe · it · assert… 도 거기에 있음). 실행 방법은 tests/unit/README.md

describe('X 화면 구조 변화 감지 (diagnoseStructure & getStructureWarnings)', () => {
  const sandbox = document.getElementById('sandbox');
  const membersUrl = parseListUrl('/i/lists/1/members');
  const profileLinks = '<a href="/user_a">A</a><a href="/user_b">B</a><a href="/user_c">C</a>';

  it('멤버 화면: UserCell 이 있으면 정상, 프로필 링크만 있고 UserCell 이 없으면 구조 변경 의심', () => {
    sandbox.innerHTML = `<div data-testid="primaryColumn"><div data-testid="UserCell"><a href="/user_a">A</a></div></div>`;
    assertDeepEqual(diagnoseStructure(sandbox, membersUrl, null), { area: 'members', ok: true });

    sandbox.innerHTML = `<div data-testid="primaryColumn"><div data-testid="NewUserRow">${profileLinks}</div></div>`;
    const res = diagnoseStructure(sandbox, membersUrl, null);
    assertEqual(res.area, 'members');
    assertEqual(res.ok, false);
    assertEqual(res.message, 'health.noUserCell', '안내는 문구 키 (팝업이 고른 언어로 보여 줌)');
  });

  it('멤버 화면이 아직 로딩 중(사용자 링크 없음)이면 판단 보류(null)', () => {
    sandbox.innerHTML = `<div data-testid="primaryColumn"><div>로딩 중</div><a href="/home">Home</a></div>`;
    assertEqual(diagnoseStructure(sandbox, membersUrl, null), null);
  });

  it('타임라인: User-Name 이 있는 트윗이면 정상, 트윗은 있는데 User-Name 이 없으면 구조 변경 의심', () => {
    sandbox.innerHTML = `<article data-testid="tweet"><div data-testid="User-Name"><span>@a</span></div></article>`;
    assertDeepEqual(diagnoseStructure(sandbox, null, null), { area: 'timeline', ok: true });

    sandbox.innerHTML = '<article data-testid="tweet"></article>'.repeat(3);
    assertEqual(diagnoseStructure(sandbox, null, null).ok, false);

    sandbox.innerHTML = '<article><a href="/user_a">A</a></article>'.repeat(3);
    const res = diagnoseStructure(sandbox, null, null);
    assertEqual(res.ok, false, '작성자 링크가 있는 article 은 있는데 data-testid="tweet" 이 없음');
  });

  it('사용자 링크가 없는 article(뉴스 화면의 기사 카드)만 있으면 트윗 화면이 아니므로 판단 보류(null)', () => {
    sandbox.innerHTML = '<article><a href="/i/trending/123">기사 제목</a></article>'.repeat(5);
    assertEqual(diagnoseStructure(sandbox, null, null), null);
  });

  it('트윗이 거의 없는 화면(설정, 빈 타임라인)은 판단 보류(null)', () => {
    sandbox.innerHTML = '<div>설정 화면</div><article></article>';
    assertEqual(diagnoseStructure(sandbox, null, null), null);
  });

  it('getStructureWarnings 는 최근 ok:false 항목만 반환', () => {
    const now = Date.UTC(2026, 10, 4);
    const day = 24 * 60 * 60 * 1000;
    const warnings = getStructureWarnings({
      members: { ok: false, message: 'm', at: now - day },
      timeline: { ok: false, message: 't', at: now - 30 * day }
    }, now, 14);
    assertEqual(warnings.length, 1);
    assertEqual(warnings[0].area, 'members');
    assertEqual(warnings[0].label, 'health.area.members');
    assertEqual(translate('en', warnings[0].label), 'Member collection');
    assertEqual(getStructureWarnings({ members: { ok: true, at: now } }, now, 14).length, 0);
    assertEqual(getStructureWarnings(undefined, now, 14).length, 0);
  });
});

describe('새 X 화면의 구조 진단 (2026-12 구조)', () => {
  const sandbox = document.getElementById('sandbox');
  const author = handle => `<div><span><a href="/${handle}">${handle}</a></span><span><a href="/${handle}"><span dir="ltr">@${handle}</span></a></span></div>`;
  const tweet = inner => `<div role="article" data-navigation-stop data-href="/a/status/1"><article role="none"><div>${inner}</div></article></div>`;

  it('타임라인: 이름 영역을 찾으면 정상, 트윗은 있는데 "@핸들" 을 못 찾으면 구조 변경 의심', () => {
    sandbox.innerHTML = tweet(author('alice'));
    assertDeepEqual(diagnoseStructure(sandbox, null, null), { area: 'timeline', ok: true });
    sandbox.innerHTML = tweet('<b>이름</b>').repeat(3);
    assertEqual(diagnoseStructure(sandbox, null, null).message, 'health.noUserName');
  });

  it('알림 화면의 알림(article)은 트윗이 아니므로 경고하지 않음 (예전 화면도)', () => {
    sandbox.innerHTML = '<div role="link" data-navigation-stop data-href="/alice"><article>팔로우했습니다</article></div>'.repeat(4);
    assertEqual(diagnoseStructure(sandbox, null, null), null);
    sandbox.innerHTML = '<article data-testid="notification"></article>'.repeat(4);
    assertEqual(diagnoseStructure(sandbox, null, null), null);
  });

  it('멤버 화면: 사용자 줄(li[data-index])이 있으면 정상, 사용자 링크만 있으면 구조 변경 의심', () => {
    const url = parseListUrl('/i/lists/1/members');
    const row = (handle, i) => `<li data-index="${i}"><div role="link" data-navigation-stop data-href="/${handle}"></div></li>`;
    sandbox.innerHTML = `<main><ul>${row('a', 0)}</ul></main>`;
    assertDeepEqual(diagnoseStructure(sandbox, url, null), { area: 'members', ok: true });
    sandbox.innerHTML = `<main>${['a', 'b', 'c'].map(h => `<div role="link" data-href="/${h}"></div>`).join('')}</main>`;
    assertEqual(diagnoseStructure(sandbox, url, null).message, 'health.noUserCell');
  });

  it('멤버 관리 창이 뜨기 전(뒤의 리스트 화면만 보임)에는 판단 보류, 알아보지 못한 창이 떠 있으면 구조 변경 의심', () => {
    const url = parseListUrl('/i/lists/1/members/suggested');
    const listPage = `<main><a href="/i/lists/1/subscribers">팔로워</a>${tweet(author('a') + author('b') + author('c'))}</main>`;
    sandbox.innerHTML = listPage;
    assertEqual(diagnoseStructure(sandbox, url, null), null);
    sandbox.innerHTML = listPage + '<div role="dialog"><a href="/a"></a><a href="/b"></a><a href="/c"></a></div>';
    assertEqual(diagnoseStructure(sandbox, url, null).message, 'health.noUserCell');
  });
});
