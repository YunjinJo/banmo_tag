// tests/unit/badges.test.js — extension/shared/badges.js 단위 테스트
// tests/test-runner.html 이 불러옵니다 (describe · it · assert… 도 거기에 있음). 실행 방법은 tests/unit/README.md

describe('타임라인 뱃지 매핑 (buildHandleMap)', () => {
  it('대소문자 무관(Case-insensitive) 핸들 검색 매핑 생성', () => {
    const lists = {
      'AI 연구자': { color: '#7928ca', mode: 'highlight', members: ['@YannLeCun', '@sama'] }
    };
    const map = buildHandleMap(lists);
    assert(map['@yannlecun'] !== undefined, '소문자 키로 조회 가능해야 함');
    assertEqual(map['@yannlecun'][0].name, 'AI 연구자');
    assertEqual(map['@yannlecun'][0].mode, 'highlight');
    assertEqual(map['@sama'][0].color, '#7928ca');
  });

  it('여러 리스트에 중복 소속된 유저의 다중 뱃지 매핑 확인 (배지 순서를 정하지 않으면 이름순)', () => {
    const lists = {
      '테크': { color: '#1d9bf0', mode: 'normal', members: ['@elonmusk'] },
      '우주': { color: '#f4212e', mode: 'highlight', members: ['@elonmusk'] }
    };
    const map = buildHandleMap(lists);
    assertEqual(map['@elonmusk'].length, 2);
    assertEqual(map['@elonmusk'][0].name, '우주');
    assertEqual(map['@elonmusk'][1].name, '테크');
  });

  it('배지 순서(priority)를 정하면 그 순서대로, 정하지 않은 리스트는 그 뒤에 이름순', () => {
    const lists = {
      'A': { color: '#111111', mode: 'normal', members: ['@x'] },
      'B': { color: '#222222', mode: 'normal', members: ['@x'], priority: 2 },
      'C': { color: '#333333', mode: 'normal', members: ['@x'], priority: 1 },
      '가': { color: '#444444', mode: 'normal', members: ['@x'] }
    };
    assertDeepEqual(buildHandleMap(lists)['@x'].map(l => l.name), ['C', 'B', '가', 'A']);
  });
});

describe('리스트 변경 시 바뀐 핸들만 다시 그리기 (diffHandleMaps & isTweetAffected)', () => {
  it('멤버 추가/삭제/색상·모드 변경된 핸들만 반환하고 그대로인 핸들은 제외', () => {
    const before = buildHandleMap({
      '테크': { color: '#111111', mode: 'normal', members: ['@same', '@removed', '@recolor'] }
    });
    const after = buildHandleMap({
      '테크': { color: '#111111', mode: 'normal', members: ['@same', '@added'] },
      '강조': { color: '#ff0000', mode: 'highlight', members: ['@recolor'] }
    });
    const changed = diffHandleMaps(before, after).sort();
    assertDeepEqual(changed, ['@added', '@recolor', '@removed']);
  });

  it('리스트 색상이 바뀌면 그 리스트의 모든 멤버가 바뀐 것으로 판단', () => {
    const before = buildHandleMap({ 'A': { color: '#111111', mode: 'normal', members: ['@a', '@b'] } });
    const after = buildHandleMap({ 'A': { color: '#222222', mode: 'normal', members: ['@a', '@b'] } });
    assertDeepEqual(diffHandleMaps(before, after).sort(), ['@a', '@b']);
    assertDeepEqual(diffHandleMaps(before, before), []);
  });

  it('트윗 처리 서명에 바뀐 핸들이 있을 때만 다시 그림', () => {
    assertEqual(isTweetAffected('@a,@b', ['@b']), true);
    assertEqual(isTweetAffected('@a,@b', new Set(['@c'])), false);
    assertEqual(isTweetAffected('@ab', ['@a']), false, '부분 문자열이 아니라 핸들 단위로 비교');
    assertEqual(isTweetAffected(undefined, ['@a']), false);
    assertEqual(isTweetAffected('@a', []), false);
  });
});

describe('배지 커스텀 스타일(!important) 적용 및 자체 노드 필터링 (applyBadgeStyle)', () => {
  const sandbox = document.getElementById('sandbox');

  it('applyBadgeStyle 호출 시 color, font-size, background-color에 !important 우선순위가 설정됨', () => {
    const badge = document.createElement('span');
    applyBadgeStyle(badge, '#7928ca', { textColor: '#00ffcc', fontSize: 14, fontFamily: 'monospace' }, true);
    assertEqual(badge.style.getPropertyPriority('color'), 'important');
    assertEqual(badge.style.getPropertyPriority('font-size'), 'important');
    assertEqual(badge.style.getPropertyValue('font-size'), '14px');
    assertEqual(badge.style.getPropertyPriority('font-family'), 'important');

    // 미니 배지는 기본 크기보다 2px 작게(최소 8px) 적용
    const miniBadge = document.createElement('span');
    applyBadgeStyle(miniBadge, '#1d9bf0', { textColor: '#ffffff', fontSize: 12, fontFamily: 'system' }, false);
    assertEqual(miniBadge.style.getPropertyValue('font-size'), '10px');
  });

  it('isOwnInjectedNode가 확장 프로그램이 주입한 배지/래퍼 노드를 정확히 판별', () => {
    sandbox.innerHTML = `
      <div class="ag-badges-wrapper" id="w">
        <span class="ag-list-badge" id="b">리스트</span>
      </div>
      <div data-testid="tweet" id="t">일반 트윗 노드</div>
    `;
    assertEqual(isOwnInjectedNode(sandbox.querySelector('#w')), true);
    assertEqual(isOwnInjectedNode(sandbox.querySelector('#b')), true);
    assertEqual(isOwnInjectedNode(sandbox.querySelector('#t')), false);
  });
});

describe('리스트별 배지 글자 스타일 (normalizeListStyle, getEffectiveBadgeSettings, setListStyle)', () => {
  it('normalizeListStyle: 올바른 항목만 남기고, 남는 게 없으면 null', () => {
    assertDeepEqual(normalizeListStyle({ textColor: '#000000', fontSize: '16', fontFamily: 'monospace', extra: 1 }),
      { textColor: '#000000', fontSize: 16, fontFamily: 'monospace' });
    assertDeepEqual(normalizeListStyle({ textColor: 'red', fontSize: 30 }), null);
    assertDeepEqual(normalizeListStyle({ fontSize: 8 }), { fontSize: 8 });
    assertEqual(normalizeListStyle(null), null);
    assertEqual(normalizeListStyle('x'), null);
  });

  it('getEffectiveBadgeSettings: 기본값 ← 공통 설정 ← 리스트 설정 순서로 덮어씀', () => {
    const common = { textColor: '#ffffff', fontSize: 12, fontFamily: 'system' };
    assertDeepEqual(getEffectiveBadgeSettings(common, { fontSize: 16 }), { textColor: '#ffffff', fontSize: 16, fontFamily: 'system' });
    assertDeepEqual(getEffectiveBadgeSettings(common, undefined), common);
    assertDeepEqual(getEffectiveBadgeSettings(common, { fontSize: 99, textColor: '#000000' }),
      { textColor: '#000000', fontSize: 12, fontFamily: 'system' }, '잘못된 값은 무시');
    assertDeepEqual(getEffectiveBadgeSettings(null, null), { textColor: '#ffffff', fontSize: 11, fontFamily: 'system' });
  });

  it('setListStyle: 일부 항목만 저장, null 은 지움, 다 지우면 style 자체 제거, 없는 리스트는 false', () => {
    const lists = { '테크': { color: '#1d9bf0', mode: 'normal', members: ['@a'] } };
    assertEqual(setListStyle(lists, '테크', { fontSize: 15 }), true);
    assertDeepEqual(lists['테크'].style, { fontSize: 15 });
    setListStyle(lists, '테크', { textColor: '#00ff00', bogus: 1 });
    assertDeepEqual(lists['테크'].style, { textColor: '#00ff00', fontSize: 15 });
    setListStyle(lists, '테크', { fontSize: null, textColor: null });
    assertEqual(lists['테크'].style, undefined);
    assertEqual(setListStyle(lists, '없음', { fontSize: 10 }), false);
  });

  it('clearAllListStyles / countListsWithStyle', () => {
    const lists = {
      A: { members: [], style: { fontSize: 15 } },
      B: { members: [] },
      C: { members: [], style: { fontFamily: 'monospace' } }
    };
    assertEqual(countListsWithStyle(lists), 2);
    assertEqual(clearAllListStyles(lists), 2);
    assertEqual(countListsWithStyle(lists), 0);
    assertEqual(lists.A.style, undefined);
  });

  it('배지 매핑에 리스트 스타일이 들어가고, 스타일이 바뀌면 그 리스트 멤버만 다시 그림 대상', () => {
    const before = { A: { color: '#111111', mode: 'normal', members: ['@a'] }, B: { color: '#222222', mode: 'normal', members: ['@b'] } };
    const after = { A: { color: '#111111', mode: 'normal', members: ['@a'], style: { fontSize: 16 } }, B: before.B };
    const map = buildHandleMap(after);
    assertDeepEqual(map['@a'][0].style, { fontSize: 16 });
    assertEqual(map['@b'][0].style, undefined, '스타일이 없으면 항목도 없음');
    assertDeepEqual(diffHandleMaps(buildHandleMap(before), map), ['@a']);
  });

  it('백업 가져오기·저장 정리·자동 수집 저장에서 리스트 스타일을 유지', () => {
    const imported = normalizeImportedLists({ '테크': { members: ['@a'], style: { fontSize: 15, textColor: 'bad' } } });
    assertDeepEqual(imported['테크'].style, { fontSize: 15 });
    const sanitized = sanitizeListsObject({ '테크 (@me)': { color: '#1d9bf0', mode: 'normal', members: ['@a'], style: { fontSize: 14 } } }).newLists;
    assertDeepEqual(sanitized['테크'].style, { fontSize: 14 });
    const saved = applyListSave({ '테크': { color: '#1d9bf0', mode: 'normal', listId: '1', members: ['@a'], style: { fontSize: 14 } } }, '테크', ['@b'], '1');
    assertDeepEqual(saved.lists['테크'].style, { fontSize: 14 });
    const replaced = applyListReplace({ '테크': { color: '#1d9bf0', mode: 'normal', listId: '1', members: ['@a'], style: { fontSize: 14 } } }, '테크', ['@b'], '1');
    assertDeepEqual(replaced.lists['테크'].style, { fontSize: 14 });
  });

  it('normalizeBadgeSettings 는 계속 빈 항목을 기본값으로 채움', () => {
    assertDeepEqual(normalizeBadgeSettings({ fontSize: 15 }), { textColor: '#ffffff', fontSize: 15, fontFamily: 'system' });
    assertDeepEqual(normalizeBadgeSettings(undefined), { textColor: '#ffffff', fontSize: 11, fontFamily: 'system' });
  });
});

describe('배지 부착 위치 (getBadgeAnchor)', () => {
  const sandbox = document.getElementById('sandbox');

  it('이름 링크가 있으면 링크의 부모 요소', () => {
    sandbox.innerHTML = `<div data-testid="User-Name" id="u"><div id="row"><a href="/alice">Alice</a></div><div><span>@alice</span></div></div>`;
    assertEqual(getBadgeAnchor(sandbox.querySelector('#u')).id, 'row');
  });

  it('링크가 없는 인용 트윗 이름 영역에서도 배지 위치를 반환 (첫 자식 요소)', () => {
    sandbox.innerHTML = `<div data-testid="User-Name" id="q"><div id="namebox"><span>Alice</span></div><div><span>@alice</span></div></div>`;
    const anchor = getBadgeAnchor(sandbox.querySelector('#q'));
    assert(anchor !== null, '배지 위치가 있어야 함');
    assertEqual(anchor.id, 'namebox');
  });

  it('인용 트윗 이름 옆에 소속 회사 배지의 링크만 있으면, 그 링크 안이 아니라 이름 영역의 첫 요소', () => {
    sandbox.innerHTML = '<div id="q"><span id="namebox"><div dir="auto">Alice</div><span id="icon"><a href="/brand"><img alt=""></a></span></span><span><span dir="ltr">@alice</span></span></div>';
    const area = sandbox.querySelector('#q');
    assertEqual(getHandleFromUserInfo(area), '@alice', '회사(@brand)가 아님');
    assertEqual(getBadgeAnchor(area).id, 'namebox');
  });
});

describe('타임라인 배지 묶기 (splitTimelineBadges, "+N")', () => {
  const mk = n => Array.from({ length: n }, (_, i) => ({ name: 'L' + i }));

  it('splitTimelineBadges: 기본은 3개까지 모두, 넘으면 앞 3개 + 나머지(+N)', () => {
    assertDeepEqual(splitTimelineBadges(mk(3)).visible.map(l => l.name), ['L0', 'L1', 'L2']);
    assertEqual(splitTimelineBadges(mk(3)).hidden.length, 0);
    const five = splitTimelineBadges(mk(5));
    assertDeepEqual(five.visible.map(l => l.name), ['L0', 'L1', 'L2']);
    assertDeepEqual(five.hidden.map(l => l.name), ['L3', 'L4']);
    assertDeepEqual(splitTimelineBadges([]), { visible: [], hidden: [] });
  });

  it('splitTimelineBadges: 보일 배지 수를 정하면 그 수만큼, 0 이면 모두, 잘못된 값은 기본값(3)', () => {
    const one = splitTimelineBadges(mk(4), 1);
    assertDeepEqual(one.visible.map(l => l.name), ['L0']);
    assertEqual(one.hidden.length, 3);
    assertDeepEqual(splitTimelineBadges(mk(4), 4).hidden, []);
    assertEqual(splitTimelineBadges(mk(12), 0).visible.length, 12);
    assertEqual(splitTimelineBadges(mk(5), -1).visible.length, 3);
    assertEqual(splitTimelineBadges(mk(5), '2').visible.length, 3);
  });

  it('splitTimelineBadges: 같은 이름 리스트는 한 번만', () => {
    const r = splitTimelineBadges([{ name: 'A' }, { name: 'A' }, { name: 'B' }, null]);
    assertDeepEqual(r.visible.map(l => l.name), ['A', 'B']);
  });

  it('isOwnInjectedNode: "+N" 묶음 배지도 자기 노드로 인식', () => {
    const more = document.createElement('span');
    more.className = 'ag-badge-more';
    assert(isOwnInjectedNode(more));
  });
});

describe('트윗에 배지 그리기 (getHandleFromUserInfo, addBadges, renderTweet, resetTweetStyle)', () => {
  const sandbox = document.getElementById('sandbox');

  // 가짜 트윗: 작성자(첫 번째)와 인용된 작성자(그 뒤)의 이름 영역 + 본문
  function makeTweet(handles, bodyHtml) {
    const names = handles.map(h => `<div data-testid="User-Name"><div><a href="/${h}">${h}</a></div><div><span>@${h}</span></div></div>`);
    sandbox.innerHTML = `<article data-testid="tweet">${names.join('')}${bodyHtml === undefined ? '<div data-testid="tweetText">본문</div>' : bodyHtml}</article>`;
    return sandbox.querySelector('article');
  }
  const badgeTexts = root => Array.from(root.querySelectorAll('.ag-list-badge'), b => b.textContent);
  const settings = AG_DEFAULT_BADGE_SETTINGS;

  it('getHandleFromUserInfo: "@핸들" 글자를 소문자로, 없으면 프로필 링크에서, 둘 다 없으면 null', () => {
    sandbox.innerHTML = `
      <div id="span"><a href="/Alice">Alice</a><span>@Alice</span></div>
      <div id="link"><a href="/Bob_01">Bob</a></div>
      <div id="none"><span>이름만</span></div>`;
    assertEqual(getHandleFromUserInfo(sandbox.querySelector('#span')), '@alice');
    assertEqual(getHandleFromUserInfo(sandbox.querySelector('#link')), '@bob_01');
    assertEqual(getHandleFromUserInfo(sandbox.querySelector('#none')), null);
  });

  it('getHandleFromUserInfo: 표시 이름이나 우리가 붙인 배지가 "@아무개" 여도 실제 핸들을 읽음', () => {
    sandbox.innerHTML = `
      <div id="linked"><a href="/mallory"><span>@alice</span></a><span class="ag-badges-wrapper"><span class="ag-list-badge">@bob</span></span><span>@mallory</span></div>
      <div id="quoted"><div><span>@alice</span><span class="ag-badges-wrapper"><span class="ag-list-badge">@bob</span></span></div><div><span>@mallory</span></div></div>
      <div id="noHandle"><div><span>@alice 팬</span></div></div>`;
    assertEqual(getHandleFromUserInfo(sandbox.querySelector('#linked')), '@mallory');
    assertEqual(getHandleFromUserInfo(sandbox.querySelector('#quoted')), '@mallory', '링크가 없는 인용 트윗은 이름 다음의 핸들');
    assertEqual(getHandleFromUserInfo(sandbox.querySelector('#noHandle')), null);
  });

  it('addBadges: 리스트 이름을 배지 글자와 툴팁으로 넣고, 다시 불러도 배지가 겹쳐 쌓이지 않음', () => {
    const tweet = makeTweet(['alice']);
    const userInfo = tweet.querySelector(AG_USER_NAME_SELECTOR);
    const lists = [{ name: '친구', color: '#1d9bf0', mode: 'normal' }, { name: '개발', color: '#7928ca', mode: 'normal' }];
    addBadges(userInfo, lists, true, settings);
    addBadges(userInfo, lists, true, settings);
    assertEqual(tweet.querySelectorAll('.ag-badges-wrapper').length, 1);
    assertDeepEqual(badgeTexts(tweet), ['친구', '개발']);
    assertEqual(tweet.querySelector('.ag-list-badge').title, '친구');
    assertEqual(tweet.querySelectorAll('.mini-badge').length, 0, '원 작성자는 일반 배지');
  });

  it('addBadges: 리스트가 보일 배지 수(기본 3개)를 넘으면 앞 3개만 보이고 나머지는 "+N" (툴팁에 전체 이름)', () => {
    const tweet = makeTweet(['alice']);
    const lists = ['가', '나', '다', '라'].map(name => ({ name, color: '#1d9bf0', mode: 'normal' }));
    addBadges(tweet.querySelector(AG_USER_NAME_SELECTOR), lists, true, settings);
    assertDeepEqual(badgeTexts(tweet), ['가', '나', '다']);
    const more = tweet.querySelector('.ag-badge-more');
    assertEqual(more.textContent, '+1');
    assertEqual(more.title, 'banmo tag 리스트 4개: 가, 나, 다, 라');
    assertEqual(more.getAttribute('aria-label'), more.title);
  });

  it('addBadges: "+N" 툴팁은 고른 언어로 (lang)', () => {
    const tweet = makeTweet(['alice']);
    const lists = ['가', '나', '다', '라'].map(name => ({ name, color: '#1d9bf0', mode: 'normal' }));
    addBadges(tweet.querySelector(AG_USER_NAME_SELECTOR), lists, true, settings, undefined, 'en');
    assertEqual(tweet.querySelector('.ag-badge-more').title, 'banmo tag lists (4): 가, 나, 다, 라');
  });

  it('renderTweet: 리스트 멤버의 트윗에 배지를 붙이고 처리 표시를 남김. 멤버가 아니면 배지 없음', () => {
    const map = buildHandleMap({ '친구': { color: '#1d9bf0', mode: 'normal', members: ['@Alice'] } });
    const member = makeTweet(['alice']);
    renderTweet(member, map, settings);
    assertDeepEqual(badgeTexts(member), ['친구']);
    assertEqual(member.dataset.agProcessed, '@alice');
    assertEqual(member.style.borderLeftStyle, '', '배지만 모드는 테두리 없음');

    const stranger = makeTweet(['zed']);
    renderTweet(stranger, map, settings);
    assertDeepEqual(badgeTexts(stranger), []);
    assertEqual(stranger.dataset.agProcessed, '@zed');
  });

  it('renderTweet: 언어(lang)를 "+N" 툴팁까지 넘김', () => {
    const lists = {};
    ['가', '나', '다', '라'].forEach((name) => { lists[name] = { color: '#1d9bf0', mode: 'normal', members: ['@alice'] }; });
    const tweet = makeTweet(['alice']);
    renderTweet(tweet, buildHandleMap(lists), settings, undefined, 'en');
    assertEqual(tweet.querySelector('.ag-badge-more').title, 'banmo tag lists (4): 가, 나, 다, 라');
  });

  it('renderTweet: 강조 모드는 왼쪽 테두리, 흐리게 모드는 data-ag-dim, 둘 다면 강조가 우선', () => {
    const lists = {
      '강조': { color: '#ff0000', mode: 'highlight', members: ['@hi', '@both'] },
      '흐림': { color: '#1d9bf0', mode: 'dim', members: ['@dim', '@both'] }
    };
    const map = buildHandleMap(lists);

    const highlighted = makeTweet(['hi']);
    renderTweet(highlighted, map, settings);
    assertEqual(highlighted.style.borderLeftWidth, '4px');
    assertEqual(highlighted.style.borderLeftStyle, 'solid');
    assertEqual(highlighted.dataset.agDim, undefined);

    const dimmed = makeTweet(['dim']);
    renderTweet(dimmed, map, settings);
    assertEqual(dimmed.dataset.agDim, 'body', '본문이 있으면 본문만 흐리게');
    assertEqual(dimmed.style.borderLeftStyle, '');

    const noBody = makeTweet(['dim'], '');
    renderTweet(noBody, map, settings);
    assertEqual(noBody.dataset.agDim, 'all', '흐리게 할 부분을 못 찾으면 트윗 전체');

    const both = makeTweet(['both']);
    renderTweet(both, map, settings);
    assertEqual(both.style.borderLeftStyle, 'solid');
    assertEqual(both.dataset.agDim, undefined);
  });

  it('renderTweet: 인용된 작성자는 미니 배지만 붙고, 그 리스트의 강조·흐리게는 트윗에 적용하지 않음', () => {
    const map = buildHandleMap({ '강조': { color: '#ff0000', mode: 'highlight', members: ['@quoted'] } });
    const tweet = makeTweet(['writer', 'quoted']);
    renderTweet(tweet, map, settings);
    const [mainInfo, quotedInfo] = tweet.querySelectorAll(AG_USER_NAME_SELECTOR);
    assertEqual(mainInfo.querySelectorAll('.ag-list-badge').length, 0);
    assertEqual(quotedInfo.querySelectorAll('.ag-list-badge.mini-badge').length, 1);
    assertEqual(tweet.style.borderLeftStyle, '');
    assertEqual(tweet.dataset.agProcessed, '@writer,@quoted');
  });

  it('renderTweet: 같은 작성자면 다시 그리지 않고, X 가 트윗 DOM 을 다른 작성자에게 재사용하면 지우고 다시 그림', () => {
    const map = buildHandleMap({
      '강조': { color: '#ff0000', mode: 'highlight', members: ['@alice'] },
      '친구': { color: '#1d9bf0', mode: 'normal', members: ['@bob'] }
    });
    const tweet = makeTweet(['alice']);
    renderTweet(tweet, map, settings);
    tweet.querySelector('.ag-list-badge').textContent = '표시';
    renderTweet(tweet, map, settings);
    assertDeepEqual(badgeTexts(tweet), ['표시'], '이미 처리한 트윗은 건드리지 않음');

    // 같은 DOM 이 @bob 의 트윗으로 바뀜
    tweet.querySelector('a').setAttribute('href', '/bob');
    tweet.querySelector('[data-testid="User-Name"] > div:last-child span').textContent = '@bob';
    renderTweet(tweet, map, settings);
    assertDeepEqual(badgeTexts(tweet), ['친구']);
    assertEqual(tweet.style.borderLeftStyle, '', '이전 작성자의 강조 테두리는 지워짐');
    assertEqual(tweet.dataset.agProcessed, '@bob');
  });

  it('resetTweetStyle: 배지 · 테두리 · 흐리게(정도 포함) · 처리 표시를 모두 지움', () => {
    const map = buildHandleMap({ '흐림': { color: '#1d9bf0', mode: 'dim', members: ['@alice'] } });
    const tweet = makeTweet(['alice']);
    renderTweet(tweet, map, settings);
    assertEqual(tweet.style.getPropertyValue('--ag-dim-opacity'), '0.45', '흐리게 정도 기본값(보통)');
    tweet.style.borderLeft = '4px solid red';
    resetTweetStyle(tweet);
    assertEqual(tweet.querySelectorAll('.ag-badges-wrapper').length, 0);
    assertEqual(tweet.style.borderLeftStyle, '');
    assertEqual(tweet.dataset.agDim, undefined);
    assertEqual(tweet.style.getPropertyValue('--ag-dim-opacity'), '');
    assertEqual(tweet.dataset.agProcessed, undefined);
  });

  it('renderTweet 표시 설정: 보일 배지 수 · 인용 트윗 배지 끄기 · 흐리게 정도', () => {
    const map = buildHandleMap({
      '가': { color: '#111111', mode: 'dim', members: ['@alice', '@quoted'] },
      '나': { color: '#222222', mode: 'normal', members: ['@alice', '@quoted'] }
    });
    const tweet = makeTweet(['alice', 'quoted']);
    renderTweet(tweet, map, settings, { maxBadges: 1, quoteBadges: false, dimLevel: 'strong' });
    const [mainInfo, quotedInfo] = tweet.querySelectorAll(AG_USER_NAME_SELECTOR);
    assertDeepEqual(badgeTexts(mainInfo), ['가']);
    assertEqual(mainInfo.querySelector('.ag-badge-more').textContent, '+1');
    assertEqual(quotedInfo.querySelectorAll('.ag-badges-wrapper').length, 0, '인용된 작성자 배지는 붙이지 않음');
    assertEqual(tweet.dataset.agDim, 'body');
    assertEqual(tweet.style.getPropertyValue('--ag-dim-opacity'), '0.25');
  });
});

describe('타임라인 배지 표시 설정 (normalizeDisplaySettings, applyBadgeLayout)', () => {
  it('normalizeDisplaySettings: 빠지거나 잘못된 값은 기본값, 올바른 값은 그대로', () => {
    assertDeepEqual(normalizeDisplaySettings(undefined), AG_DEFAULT_DISPLAY_SETTINGS);
    assertDeepEqual(normalizeDisplaySettings('x'), AG_DEFAULT_DISPLAY_SETTINGS);
    const custom = { maxBadges: 0, ellipsis: false, nameWidth: 14, badgeShape: 'square', quoteBadges: false, dimLevel: 'light' };
    assertDeepEqual(normalizeDisplaySettings(custom), custom);
    const bad = normalizeDisplaySettings({
      maxBadges: 11, ellipsis: 'no', nameWidth: 31, badgeShape: 'toString', quoteBadges: 1, dimLevel: '__proto__'
    });
    assertDeepEqual(bad, AG_DEFAULT_DISPLAY_SETTINGS);
    assertEqual(normalizeDisplaySettings({ maxBadges: null }).maxBadges, 3, 'null 은 "모두"(0)가 아님');
    assertEqual(normalizeDisplaySettings({ maxBadges: 2.5 }).maxBadges, 3);
    assertEqual(normalizeDisplaySettings({ maxBadges: '5' }).maxBadges, 3, '글자로 된 숫자는 받지 않음');
  });

  it('normalizeDisplaySettings: 숫자 설정은 범위 안의 정수면 모두 받음 (보일 배지 수 0–10, 줄일 길이 4–30)', () => {
    assertEqual(normalizeDisplaySettings({ maxBadges: 10 }).maxBadges, 10);
    assertEqual(normalizeDisplaySettings({ maxBadges: 7 }).maxBadges, 7);
    assertEqual(normalizeDisplaySettings({ maxBadges: -1 }).maxBadges, 3);
    [4, 7, 12, 30].forEach(w => assertEqual(normalizeDisplaySettings({ nameWidth: w }).nameWidth, w));
    [3, 31, 12.5, '12', null].forEach(w => assertEqual(normalizeDisplaySettings({ nameWidth: w }).nameWidth, 10, String(w)));
    // 예전 선택 목록의 값(6 / 8 / 10 / 14 / 20)도 그대로
    [6, 8, 14, 20].forEach(w => assertEqual(normalizeDisplaySettings({ nameWidth: w }).nameWidth, w));
    assertDeepEqual(AG_DISPLAY_NUMBER_RANGES, { maxBadges: { min: 0, max: 10 }, nameWidth: { min: 4, max: 30 } });
  });

  it('parseDisplayNumber: 입력란의 글자 → 숫자 (범위를 넘으면 clamp 일 때만 가장 가까운 값)', () => {
    assertEqual(parseDisplayNumber('maxBadges', '2', false), 2);
    assertEqual(parseDisplayNumber('maxBadges', ' 0 ', false), 0, '0 = 모두, 앞뒤 공백 무시');
    assertEqual(parseDisplayNumber('maxBadges', '05', false), 5);
    assertEqual(parseDisplayNumber('maxBadges', '50', false), null, '적는 중에는 범위 밖이면 저장하지 않음');
    assertEqual(parseDisplayNumber('maxBadges', '50', true), 10);
    assertEqual(parseDisplayNumber('nameWidth', '2', true), 4);
    assertEqual(parseDisplayNumber('nameWidth', '12', false), 12);
    assertEqual(parseDisplayNumber('nameWidth', '999999', true), 30);
    ['', '  ', '-1', '1.5', '1e2', 'abc', '1234567'].forEach(t => assertEqual(parseDisplayNumber('nameWidth', t, true), null, `"${t}"`));
    assertEqual(parseDisplayNumber('maxBadges', null, true), null);
    assertEqual(parseDisplayNumber('maxBadges', 3, false), 3, '숫자도 받음');
    assertEqual(parseDisplayNumber('dimLevel', '1', true), null, '숫자 설정이 아님');
    assertEqual(parseDisplayNumber('toString', '1', true), null);
  });

  it('applyBadgeLayout: 말줄임 폭과 모서리를 CSS 변수로 (말줄임을 끄면 이름 줄 폭까지)', () => {
    const wrap = document.createElement('span');
    applyBadgeLayout(wrap, null);
    assertEqual(wrap.style.getPropertyValue('--ag-badge-max-w'), '10em');
    assertEqual(wrap.style.getPropertyValue('--ag-badge-radius'), '12px');
    applyBadgeLayout(wrap, { ellipsis: true, nameWidth: 6, badgeShape: 'square' });
    assertEqual(wrap.style.getPropertyValue('--ag-badge-max-w'), '6em');
    assertEqual(wrap.style.getPropertyValue('--ag-badge-radius'), '4px');
    applyBadgeLayout(wrap, { ellipsis: false, nameWidth: 6 });
    assertEqual(wrap.style.getPropertyValue('--ag-badge-max-w'), '100%');
  });
});

// 새 X 화면(2026-12): data-testid 가 없음. 자세한 구조는 tests/fixtures/synthetic/new-home-timeline.html
describe('새 X 화면의 트윗에 배지 그리기 (getTweetAuthors, getNameAreaFromHandle)', () => {
  const sandbox = document.getElementById('sandbox');
  const settings = AG_DEFAULT_BADGE_SETTINGS;
  const names = (handle, id) => `<div ${id ? `id="_r_1_-author"` : ''} class="names"><span class="name"><a href="/${handle}"><div dir="auto">${handle}</div></a></span>` +
    `<span><a href="/${handle}"><span dir="ltr">@${handle}</span></a></span></div>`;
  const reply = handle => `<div id="_r_1_-reply">답글 대상: <a href="/${handle}"><span dir="ltr">@${handle}</span></a></div>`;
  const quote = handle => `<div data-slot="embedded-tweet-frame" role="link" data-navigation-stop data-href="/${handle}/status/2"><article><div>` +
    `<div class="names quoted"><span class="name"><div dir="auto">${handle}</div></span><span><span dir="ltr">@${handle}</span></span></div>` +
    `<div dir="auto"><span>인용된 본문</span></div></div></article></div>`;
  const tweetHtml = (handle, extra) => `<div role="article" data-navigation-stop data-href="/${handle}/status/1"><article role="none"><div>` +
    `<div><div><a href="/${handle}"><img alt=""></a></div>${names(handle, true)}</div>${extra || ''}` +
    `<div dir="auto"><span id="_r_1_-text">본문</span></div></div></article></div>`;
  function makeTweet(html) {
    sandbox.innerHTML = html;
    return sandbox.querySelector(AG_TWEET_SELECTOR);
  }
  const badges = root => Array.from(root.querySelectorAll('.ag-list-badge'), b => b.textContent);
  const map = buildHandleMap({
    '강조': { color: '#ff0000', mode: 'highlight', members: ['@alice'] },
    '흐림': { color: '#00aa00', mode: 'dim', members: ['@bob'] }
  });

  it('AG_TWEET_SELECTOR: 타임라인의 트윗과 연 트윗만 찾고, 인용 카드 · 알림은 트윗으로 보지 않음', () => {
    const count = (html) => { sandbox.innerHTML = html; return sandbox.querySelectorAll(AG_TWEET_SELECTOR).length; };
    assertEqual(count(tweetHtml('alice', quote('bob'))), 1, '인용 카드는 따로 세지 않음');
    assertEqual(count('<div data-navigation-stop tabindex="-1"><article></article></div>'), 1, '연 트윗 (자기 주소가 없음)');
    assertEqual(count('<div role="link" data-navigation-stop data-href="/alice"><article></article></div>'), 0, '알림');
  });

  it('getTweetAuthors: 이름 영역을 "@핸들" 에서 찾고, 답글 대상의 "@핸들" 은 작성자로 보지 않음', () => {
    const tweet = makeTweet(tweetHtml('alice', reply('bob') + quote('carol')));
    const authors = getTweetAuthors(tweet);
    assertDeepEqual(authors.map(a => [a.element.classList.contains('names'), a.isMain]), [[true, true], [true, false]]);
    assertDeepEqual(authors.map(a => getHandleFromUserInfo(a.element)), ['@alice', '@carol']);
  });

  it('getTweetAuthors: 원 작성자를 못 찾고 인용된 작성자만 찾으면, 인용된 작성자를 원 작성자로 보지 않음', () => {
    const tweet = makeTweet(`<div role="article" data-navigation-stop data-href="/x/status/1"><article role="none">${quote('alice')}</article></div>`);
    assertDeepEqual(getTweetAuthors(tweet).map(a => a.isMain), [false]);
    renderTweet(tweet, map, settings);
    assertEqual(tweet.querySelectorAll('.mini-badge').length, 1);
    assertEqual(tweet.style.borderLeftStyle, '', '인용된 사람의 강조는 트윗에 적용하지 않음');
  });

  it('getNameAreaFromHandle: 형제가 없으면(이름이 없는 구조) null', () => {
    sandbox.innerHTML = '<div id="card"><div><span><span dir="ltr">@alice</span></span></div></div>';
    const card = sandbox.querySelector('#card');
    assertEqual(getNameAreaFromHandle(card.querySelector('[dir="ltr"]'), card), null);
  });

  it('renderTweet: 이름과 @핸들 사이에 배지를 붙이고, 인용된 작성자는 미니 배지. 다시 불러도 그대로', () => {
    const tweet = makeTweet(tweetHtml('alice', quote('bob')));
    renderTweet(tweet, map, settings);
    assertDeepEqual(badges(tweet), ['강조', '흐림']);
    assertEqual(tweet.querySelector('#_r_1_-author .name').lastElementChild.className, 'ag-badges-wrapper', '이름 바로 뒤');
    assertEqual(tweet.querySelector('.quoted .name').lastElementChild.querySelectorAll('.mini-badge').length, 1);
    assertEqual(tweet.style.borderLeftStyle, 'solid');
    assertEqual(tweet.dataset.agProcessed, '@alice,@bob');
    renderTweet(tweet, map, settings);
    assertEqual(tweet.querySelectorAll('.ag-badges-wrapper').length, 2);
    resetTweetStyle(tweet);
    assertEqual(tweet.querySelectorAll('.ag-badges-wrapper').length, 0);
  });

  it('renderTweet: X 가 이름 줄만 새로 그려 배지가 사라졌으면, 작성자가 같아도 다시 붙임 (배지가 없는 사람 · 끈 인용 배지는 다시 그리지 않음)', () => {
    const tweet = makeTweet(tweetHtml('alice', quote('bob') + quote('carol')));
    const redrawName = (selector) => {
      const block = tweet.querySelector(selector);
      const fresh = block.cloneNode(true);
      fresh.querySelectorAll('.ag-badges-wrapper').forEach(w => w.remove());
      block.replaceWith(fresh);
    };
    renderTweet(tweet, map, settings);
    redrawName('#_r_1_-author');
    assertDeepEqual(badges(tweet), ['흐림'], '원 작성자의 배지가 사라짐');
    renderTweet(tweet, map, settings);
    assertDeepEqual(badges(tweet), ['강조', '흐림']);
    redrawName('.quoted');
    renderTweet(tweet, map, settings);
    assertDeepEqual(badges(tweet), ['강조', '흐림']);

    const noQuotes = { quoteBadges: false };
    resetTweetStyle(tweet);
    renderTweet(tweet, map, settings, noQuotes);
    const wrapper = tweet.querySelector('.ag-badges-wrapper');
    renderTweet(tweet, map, settings, noQuotes);
    assertEqual(tweet.querySelector('.ag-badges-wrapper') === wrapper, true, '있어야 할 배지가 모두 있으면 그대로');
  });

  it('renderTweet: 흐리게 모드는 본문을 찾아 본문만 흐리게', () => {
    const tweet = makeTweet(tweetHtml('bob'));
    renderTweet(tweet, map, settings);
    assertEqual(tweet.dataset.agDim, 'body');
  });
});
