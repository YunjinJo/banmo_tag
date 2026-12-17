// content.js — X(x.com / twitter.com) 페이지 안에서 실행
//   1) 리스트 멤버 화면에서 멤버를 읽어 저장 (background.js 로 전송).
//      목록을 맨 위부터 끝까지 본 것이 확인되면, X 리스트에서 뺀 멤버도 저장 목록에서 지움
//   2) 타임라인 트윗 작성자 옆에 리스트 배지를 붙이고 강조/흐리게 표시
//   3) X 화면 구조가 바뀌었는지 점검해 팝업 경고용으로 기록
//
// 이 파일은 "언제 · 무엇을" 을 맡습니다: 저장 데이터와 화면 변화를 지켜보다가 필요한 일을 시킵니다.
// 팝업에 돌려주는 안내(message)는 문구 키(shared/i18n.js)이고, 팝업이 사용자가 고른 언어로 바꿔 보여 줍니다.
// "어떻게"(화면에서 이름·멤버 읽기, 트윗에 배지 그리기, 구조 진단)는 manifest 에서 먼저 로드되는 shared/ 에 있습니다.
//   shared/list-page.js  parseListUrl, getMemberListDialog, getListNameFromPage, extractMembersFromContainer, readMemberListWindow …
//   shared/badges.js     buildHandleMap, renderTweet, resetTweetStyle …
//   shared/health.js     diagnoseStructure
// 전체를 즉시 실행 함수로 감싸, 팝업이 다시 주입(chrome.scripting)해도 두 번 실행되지 않게 합니다.
//
// 목차
//   0. 시작 조건 / 상수 / 상태
//   1. 확장 프로그램 연결 · 타이머
//   2. 저장 데이터 불러오기 · 변경 반영
//   3. 멤버 수집 · 뺀 멤버 정리(자동 · 팝업 요청)
//   4. 팝업 메시지 처리
//   5. 타임라인 배지
//   6. 화면 구조 점검
//   7. 화면 변화 감지 · 시작
(() => {
  // ==========================================
  // 0. 시작 조건 / 상수 / 상태
  // ==========================================

  if (window.__agContentLoaded) return;
  // shared/ 파일이 없으면 어떤 기능도 동작할 수 없으므로, 원인을 분명히 남기고 중단
  if (typeof sanitizeListsObject !== 'function') {
    console.error('[banmo_tag] shared/ 파일이 로드되지 않았습니다. 확장 프로그램을 새로고침해주세요.');
    return;
  }
  window.__agContentLoaded = true;

  const DEFAULT_BADGE_SETTINGS = AG_DEFAULT_BADGE_SETTINGS;
  // 한 번에 모아 둘 "변경된 트윗" 최대 수. 넘으면 전체를 다시 훑는 편이 빠름
  const MAX_PENDING_TWEETS = 300;
  // 화면 구조 점검: 같은 결과가 이 시간 이상 유지될 때만 기록 (로딩 중 일시적인 상태 무시)
  const HEALTH_SETTLE_MS = 2500;
  // 뺀 멤버 자동 정리: 목록 끝에 닿은 상태가 이 시간 동안 그대로일 때만 (X 가 다음 쪽을 불러오기 직전일 수 있음)
  const AUTO_REMOVE_SETTLE_MS = 2500;
  // 새 X 화면에서 불러온 멤버가 딱 20의 배수일 때: 다음 20명이 아무 표시 없이 늦게 올 수 있어 더 오래 기다림
  const AUTO_REMOVE_FULL_PAGES_SETTLE_MS = 10000;
  // 화면을 옮긴 직후에는 이전 화면이 그대로 보이므로(실제 X 에서 0.1~0.4초) 이 시간 동안은 아무것도 읽지 않음
  const NAVIGATION_SETTLE_MS = 1000;
  // 그 뒤에도 이전 화면의 사용자 목록이 남아 있다고 보는 최대 시간 (leftover)
  const LEFTOVER_MAX_MS = 10000;
  // 스크롤 중 멤버를 읽는 최소 간격. 화면 변화가 멈춘 뒤에만 읽으면 스크롤하는 동안 지나간 멤버를 놓침
  const SCROLL_SAMPLE_MS = 250;
  // 목록의 끝이 확인되지 않았을 때 다시 확인하기까지 기다리는 시간
  const END_RECHECK_MS = 1000;
  // [끝까지 스캔]: 한 번 스크롤한 뒤 X 가 줄을 그릴 때까지 기다리는 시간, 그 밖의 확인 간격, 맨 위로 돌아간 뒤 기다리는 시간
  const AUTO_SCAN_STEP_MS = 700;
  const AUTO_SCAN_WAIT_MS = 500;
  const AUTO_SCAN_TOP_MS = 1000;
  // [끝까지 스캔]: 최대 시간 (아주 큰 리스트나 끝나지 않는 화면에 대비)
  const AUTO_SCAN_MAX_MS = 15 * 60 * 1000;

  // 저장된 리스트 (정제된 상태)
  let listData = {};
  // 핸들(소문자) → 소속 리스트 정보 배열 (예: '@alice': [{ name: '친구', color: '#f00', mode, style? }])
  let handleToListsMap = {};
  let badgeSettings = { ...DEFAULT_BADGE_SETTINGS };
  // 타임라인 배지 표시 설정 (보일 배지 수 · 말줄임 · 모양 · 인용 배지 · 흐리게 정도). 팝업 [설정]에서 바꿈
  let displaySettings = normalizeDisplaySettings();
  // 화면 언어 (uiSettings.language). 타임라인 배지의 +N 툴팁에 씀. 팝업 [설정]에서 바꿈
  let uiLanguage = normalizeUiSettings().language;
  // 마지막으로 background 에 보낸 (리스트명 + 멤버) 서명 — 같은 데이터 반복 전송 방지
  let lastSentSignature = '';
  let lastUrl = location.href;
  let lastPath = location.pathname;
  // X 는 화면을 옮길 때 주소를 먼저 바꾸고, 새 화면이 준비될 때까지(실제 X 에서 0.1~0.4초, 느리면 더) 이전 화면을 그대로 둠.
  // 그 사이에 이전 화면의 사람(다른 리스트의 멤버, 팔로워 등)을 새 주소의 리스트 멤버로 읽지 않도록,
  // 주소가 바뀌는 순간 보이던 사용자 목록을 기억해 둠 (rememberLeftover). 새 화면이 나온 것을 확인하면 null
  // { handles: 줄(요소) → 핸들, lists: 줄들이 들어 있던 목록(요소), rows: 줄 번호(data-index) → 핸들, people: 줄들의 핸들,
  //   until: 이 시각까지는 이전 화면의 것이 하나라도 섞여 있으면 읽지 않음 }
  let leftover = null;
  let navigatedAt = 0;
  // 주소가 바뀌는 순간 화면에서 읽히던 이름 (이전 화면의 제목을 새 리스트의 이름으로 쓰지 않게)
  let previousPageName = '';
  // 리스트 화면에서 마지막으로 본 사용자 줄 → 그 줄의 핸들. 주소와 화면이 한꺼번에 바뀌었을 때 X 가 다시 쓴 줄을 알아보는 데 씀
  let knownCells = new WeakMap();
  let isShutDown = false;
  const pendingTimers = new Set();

  // 이번 방문에서 멤버 화면에 나타난 멤버 누적:
  //   listId → { listName, nameReliable, handles: Map<소문자, 원래 표기>, progress, fromTop, endSince, endCount }
  // X 목록은 가상 스크롤이라 화면 밖 멤버는 DOM 에서 사라지므로, 뺀 멤버 정리는 이 누적 목록을 씀
  // - progress · fromTop: 맨 위부터 빠짐없이 이어서 봤는지 (shared/list-page.js trackMemberListProgress)
  // - endSince · endCount: 목록 끝에 닿은 상태가 언제부터, 멤버 몇 명일 때부터 유지됐는지
  const seenByList = new Map();
  // 마지막으로 요청한 자동 정리 (리스트 ID + 지울 멤버) — 같은 요청 반복 방지
  let lastAutoRemoveSignature = '';
  // 마지막으로 요청한 이름 맞추기 (리스트 ID + 이름) — 리스트 메인 화면에서 같은 요청 반복 방지
  let lastRenameSignature = '';
  let lastSampleAt = 0;
  let endRecheckPending = false;

  // [끝까지 스캔] 상태 (없으면 null):
  //   { state: 'running' | 'done' | 'stopped' | 'failed', listId, listName, message, startedAt, scan(nextAutoScanStep 기록),
  //     reported(팝업이 결과를 사용자에게 보여 줬는지: 팝업이 닫힌 사이에 끝났으면 다음에 열 때 보여 줌) }
  // 스캔 중이거나 끝까지 스캔한 리스트는 뺀 멤버를 자동으로 지우지 않음 → 팝업이 미리보기 확인 상자를 띄움
  let autoScan = null;

  // 화면 구조 점검 상태: storage 의 structureHealth, 그리고 아직 기록하지 않은 최근 결과(area → { ok, message, firstAt })
  let storedHealth = {};
  const pendingHealth = {};

  // DOM 변경으로 다시 처리할 트윗 (전체를 매번 훑지 않기 위해 모아 둠)
  const pendingTweets = new Set();
  let needsFullScan = true;

  // ==========================================
  // 1. 확장 프로그램 연결 · 타이머
  // ==========================================

  // 확장 프로그램이 업데이트/새로고침되면 기존 탭의 content script 는 고아 상태가 되어
  // chrome.* 호출마다 "Extension context invalidated" 오류를 냅니다. 이를 감지해 스스로 멈춥니다.
  function isContextValid() {
    try {
      return !!(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function shutdown() {
    if (isShutDown) return;
    isShutDown = true;
    observer.disconnect();
    window.removeEventListener('popstate', checkUrlChange);
    document.removeEventListener('scroll', onMemberListScroll, true);
    removeAutoScanInputListeners();
    pendingTimers.forEach(clearTimeout);
    pendingTimers.clear();
    window.__agContentLoaded = false;
  }

  // shutdown 때 한꺼번에 취소할 수 있는 setTimeout
  function schedule(fn, delay) {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      fn();
    }, delay);
    pendingTimers.add(id);
  }

  // 읽은 리스트 이름을 이 탭 안에서 기억해 두는 곳 (getListNameFromPage 가 씀). sessionStorage 를 쓸 수 없으면 조용히 넘어감
  const listNameCache = {
    get(key) {
      try { return sessionStorage.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { sessionStorage.setItem(key, value); } catch { /* 용량 초과 등은 무시 */ }
    }
  };

  // ==========================================
  // 2. 저장 데이터 불러오기 · 변경 반영
  // ==========================================

  // 저장 형식 정리(마이그레이션) 결과를 저장하는 일은 background/popup 이 하고, 여기서는 메모리에서만 정제
  function applyLists(rawLists) {
    listData = sanitizeListsObject(rawLists || {}).newLists;
    handleToListsMap = buildHandleMap(listData);
  }

  function loadData() {
    chrome.storage.local.get(['lists', 'badgeSettings', 'displaySettings', 'structureHealth', 'uiSettings'], (result) => {
      if (chrome.runtime.lastError) return;
      applyLists(result.lists);
      badgeSettings = { ...DEFAULT_BADGE_SETTINGS, ...(result.badgeSettings || {}) };
      displaySettings = normalizeDisplaySettings(result.displaySettings);
      uiLanguage = normalizeUiSettings(result.uiSettings).language;
      storedHealth = result.structureHealth || {};
      // 데이터가 오기 전에 빈 데이터로 처리된 트윗이 있을 수 있으므로 초기화 후 다시 처리
      clearProcessedStyles();
      processTimeline();
    });
  }

  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local' || isShutDown) return;

    if (changes.structureHealth) {
      storedHealth = changes.structureHealth.newValue || {};
    }

    let changedHandles = null;
    if (changes.lists) {
      const oldMap = handleToListsMap;
      applyLists(changes.lists.newValue);
      // 리스트가 지워졌거나 바뀌었을 수 있으므로, 현재 화면의 멤버를 다시 보낼 수 있게 서명 초기화
      lastSentSignature = '';
      lastAutoRemoveSignature = '';
      lastRenameSignature = '';
      // 멤버 화면을 이미 끝까지 본 상태에서 저장 목록이 바뀌었으면(백업 가져오기 등) 다시 맞춤
      schedule(syncRemovedMembers, 50);
      changedHandles = diffHandleMaps(oldMap, handleToListsMap);
    }

    // 화면 언어가 바뀌면 +N 툴팁을 다시 그림 (테마·정렬만 바뀐 경우는 그대로)
    const nextLanguage = changes.uiSettings ? normalizeUiSettings(changes.uiSettings.newValue).language : uiLanguage;
    const languageChanged = nextLanguage !== uiLanguage;
    uiLanguage = nextLanguage;

    if (changes.badgeSettings || changes.displaySettings || languageChanged) {
      // 배지 글자 스타일 · 표시 설정 · 언어는 모든 배지에 영향을 주므로 전체 다시 그리기
      if (changes.badgeSettings) badgeSettings = { ...DEFAULT_BADGE_SETTINGS, ...(changes.badgeSettings.newValue || {}) };
      if (changes.displaySettings) displaySettings = normalizeDisplaySettings(changes.displaySettings.newValue);
      clearProcessedStyles();
      processTimeline();
    } else if (changedHandles && changedHandles.length > 0) {
      // 리스트 변경은 표시가 달라진 사람의 트윗만 다시 그림 (멤버 화면 스크롤 중 잦은 저장에도 가볍게)
      refreshTweetsByHandles(changedHandles);
    }
  });

  // ==========================================
  // 3. 멤버 수집 · 뺀 멤버 정리(자동 · 팝업 요청)
  // ==========================================

  // 멤버를 읽을 곳 (멤버 창이 열려 있으면 창 안만, 아니면 본문만)
  function getMemberContainer(dialog) {
    return dialog || getPageColumn(document);
  }

  // 멤버 화면에서 본 멤버를 이번 방문 누적 목록에 더함.
  // view: 지금 보이는 구간 (shared/list-page.js readMemberListWindow), removed: 관리 창에서 방금 뺀 사람들 (누적 목록에서도 뺌)
  function rememberSeenMembers(listId, listName, nameReliable, members, view, removed) {
    let seen = seenByList.get(listId);
    if (!seen) {
      seen = { listName, nameReliable, handles: new Map(), progress: {}, fromTop: false, endSince: 0, endCount: 0 };
      seenByList.set(listId, seen);
    }
    seen.listName = listName;
    seen.nameReliable = nameReliable;
    seen.fromTop = trackMemberListProgress(seen.progress, members, view.atTop, view.rows);
    removed.forEach(handle => seen.handles.delete(handle.toLowerCase()));
    members.forEach((member) => {
      const lower = member.toLowerCase();
      if (!seen.handles.has(lower)) seen.handles.set(lower, member);
    });
  }

  // 지금 화면에서 수집할 수 있는 멤버를 읽고 이번 방문 누적 목록에 더함.
  // 성공: { success: true, urlInfo, listName, nameReliable, members, atEnd, fullPages }, 실패: { success: false, message: 문구 키 }
  // members: 지금 보이는 멤버. 멤버 화면(또는 멤버 창)에서는 이번 방문에서 본 멤버 모두
  // nameReliable: 이름을 믿을 만한 곳에서 읽었는지. true 일 때만 저장된 리스트 이름을 이 이름으로 바꿈 (X 에서 이름이 바뀐 경우)
  // atEnd: 지금 보이는 구간이 멤버 목록의 끝인지 (멤버 화면·멤버 창에서만 true 가 될 수 있음)
  // fullPages: 끝으로 보이지만 다음 쪽이 늦게 올 수도 있는지 (shared/list-page.js readNewMemberListWindow)
  function collectVisibleMembers(isManual) {
    checkUrlChange(); // 화면 변화 없이 주소만 바뀌었을 수 있음
    const urlInfo = parseListUrl(location.pathname);
    // 리스트가 아닌 화면에서는 DOM 을 살펴보기 전에 바로 종료
    if (!urlInfo) {
      return { success: false, message: 'err.notListPage' };
    }
    const isSettling = Date.now() - navigatedAt < NAVIGATION_SETTLE_MS;
    const dialog = getMemberListDialog(document);

    // 리스트 메인 화면은 자동 수집 대상이 아니라 아래에서 막히지만, 이름이 가장 확실히 보이는 화면이므로
    // 막기 전에 이름을 한 번 읽어 세션 캐시를 채워 두고(이후 멤버 화면에서 사용), 저장된 이름도 맞춤.
    // 주소가 막 바뀌었어도 본문에 이 리스트의 링크가 있으면 새 화면이 나온 것이므로 바로 읽음 (곧바로 [멤버]를 누를 수 있음)
    if (urlInfo.isMain && !dialog && !isManual &&
      (isSettling ? isListPageColumn(getPageColumn(document), urlInfo) : !isPreviousPageName(urlInfo))) {
      const mainInfo = {};
      const mainName = getListNameFromPage(document, urlInfo, null, listNameCache, mainInfo);
      if (mainInfo.reliable === true) followListNameOnMainPage(urlInfo.listId, mainName);
    }
    if (isSettling) return { success: false, message: 'err.noPureMembers' };

    const blockReason = getScrapeBlockReason(urlInfo, dialog || document, dialog, isManual);
    if (blockReason) return { success: false, message: blockReason };

    // 이름보다 멤버를 먼저 확인: 멤버 창이 뜨기 전에 이름을 읽으면 이전 화면의 제목("내 홈 타임라인" 등)이 이 리스트의 이름으로 세션 캐시에 남음
    const container = getMemberContainer(dialog);
    let members = hasLeftoverCells(container, dialog) ? [] : extractMembersFromContainer(container, dialog);
    if (members.length === 0) {
      return { success: false, message: 'err.noPureMembers' };
    }

    const nameInfo = {};
    const listName = getListNameFromPage(document, urlInfo, dialog, listNameCache, nameInfo);
    const nameReliable = nameInfo.reliable === true;
    if (isSystemListName(listName)) {
      return { success: false, message: 'err.nameUnknown' };
    }

    // 뺀 멤버 정리용 누적은 멤버 화면(또는 멤버 창)에서 본 멤버만
    let atEnd = false;
    let fullPages = false;
    if (urlInfo.isMembers || dialog) {
      const view = readMemberListWindow(container, dialog);
      rememberSeenMembers(urlInfo.listId, listName, nameReliable, members, view, getNonMemberHandles(dialog));
      atEnd = view.atEnd;
      fullPages = view.fullPages === true;
      // 쉬지 않고 스크롤하면 저장할 때는 이미 지나간 멤버가 있으므로, 이번 방문에서 본 멤버를 모두 돌려줌
      members = Array.from(seenByList.get(urlInfo.listId).handles.values());
    }

    return { success: true, urlInfo, listName, nameReliable, members, atEnd, fullPages };
  }

  // 예전 화면에서 리스트 화면으로 옮겼는데 아직 이전 화면의 제목이 보이는지. 본문에 이 리스트의 링크가 있으면 새 화면이 나온 것
  function isPreviousPageName(urlInfo) {
    return previousPageName !== '' && !isListPageColumn(getPageColumn(document), urlInfo) &&
      getListNameFromPage(document, urlInfo, null) === previousPageName;
  }

  // 리스트 메인 화면에서 실제 이름을 읽었을 때: 저장된 같은 리스트가 임시 이름("리스트 (ID)")이거나 X 에서 이름이 바뀌었으면
  // background 에 이름을 맞춰 달라고 요청 (멤버 화면 주소로 바로 들어가 임시 이름으로 저장된 리스트가 여기서 실제 이름이 됨).
  // 바꿀 게 있을 때만, 같은 요청은 한 번만 보냄 (리스트 화면은 스크롤할 때마다 여기를 지남)
  function followListNameOnMainPage(listId, listName) {
    if (!applyListRenameFromPage(listData, listName, listId).changed) return;
    const signature = listId + '|' + listName;
    if (signature === lastRenameSignature) return;
    lastRenameSignature = signature;
    try {
      chrome.runtime.sendMessage({ action: 'renameListFromPage', data: { listName, listId } }, (response) => {
        // 실패했으면 다음에 다시 시도할 수 있게
        if (chrome.runtime.lastError || !response || !response.success) lastRenameSignature = '';
      });
    } catch {
      lastRenameSignature = '';
      if (!isContextValid()) shutdown();
    }
  }

  // 스크롤하는 동안에도 지나가는 멤버를 누적 목록에 더함 (저장 요청은 화면 변화가 멈춘 뒤 debouncedProcess 에서)
  function isMembersScreen() {
    const urlInfo = parseListUrl(location.pathname);
    return !!(urlInfo && urlInfo.isMembers);
  }

  // 새 화면에서 리스트의 첫 화면인데 이름을 아직 못 읽었는지 (새 화면의 멤버 화면에는 이름이 없어, 여기서 읽어 두지 못하면 임시 이름이 됨)
  function isListNameNeeded() {
    const urlInfo = parseListUrl(location.pathname);
    return !!(urlInfo && urlInfo.isMain) && isNewLayout(document) && !listNameCache.get('ag_list_name_' + urlInfo.listId);
  }

  function sampleMembersWhileScrolling() {
    const now = Date.now();
    if (now - lastSampleAt < SCROLL_SAMPLE_MS) return;
    if (!isMembersScreen() && !isListNameNeeded()) return;
    lastSampleAt = now;
    collectVisibleMembers(false);
  }

  // 멤버를 읽어 background 에 저장 요청
  // - isManual: 팝업 [⚡ 가져오기] 요청 (자동 수집 화면 제한과 중복 전송 방지를 건너뜀)
  // - onSaved: background 저장 결과를 받을 콜백 (팝업에 실제 결과를 전달할 때)
  function scrapeListMembers(isManual = false, onSaved = null) {
    const collected = collectVisibleMembers(isManual);
    if (!collected.success) return collected;
    const { urlInfo, listName, nameReliable, members } = collected;

    // 같은 데이터는 다시 보내지 않음 (스크롤/DOM 변경마다 background 를 오가지 않게)
    const signature = buildScrapeSignature(listName, members);
    if (!isManual && signature === lastSentSignature) {
      return { success: true, listName, count: members.length, unchanged: true };
    }
    lastSentSignature = signature;

    const reportFailure = (response) => {
      lastSentSignature = ''; // 다음 시도에서 다시 보낼 수 있게
      if (!onSaved) return;
      onSaved({
        success: false,
        message: (response && (response.message || response.error)) || 'err.saveFailedRetry'
      });
    };

    try {
      const message = { action: 'saveListMembers', data: { listName, listId: urlInfo.listId, members, nameReliable } };
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError || !response || !response.success) {
          reportFailure(response);
          return;
        }
        if (onSaved) {
          onSaved({ success: true, listName: response.listName || listName, count: response.count, added: response.added || 0 });
        }
      });
    } catch {
      lastSentSignature = '';
      if (!isContextValid()) shutdown();
      return { success: false, message: 'err.disconnected' };
    }

    return { success: true, pending: true, listName, count: members.length };
  }

  // 뺀 멤버 자동 정리: 멤버 목록을 맨 위부터 끝까지 빠짐없이 본 것이 확인되면,
  // 이번 방문에서 한 번도 보이지 않은 저장 멤버(= X 리스트에서 뺀 멤버)를 지우도록 background 에 요청.
  // 끝까지 봤는지 알 수 없거나 지울 멤버가 너무 많으면 아무것도 하지 않음 → 팝업 [뺀 멤버 정리]로 확인 후 진행
  function syncRemovedMembers(isRecheck) {
    if (isShutDown) return;
    const collected = collectVisibleMembers(false);
    if (!collected.success) return;
    const listId = collected.urlInfo.listId;
    const seen = seenByList.get(listId);
    if (!seen) return;
    // [끝까지 스캔] 중이거나 끝낸 리스트: 팝업의 미리보기 확인 상자에서 사용자가 정함
    if (isAutoScanHolding(listId)) return;
    if (!seen.fromTop || !collected.atEnd) {
      seen.endSince = 0;
      // 맨 위부터 보고 있는데 끝이 확인되지 않음: 화면 변화 없이 끝 상태가 될 수 있으므로
      // (불러오는 표시가 숨겨짐, 높이만 바뀜) 잠시 뒤 한 번만 더 확인. 다시 확인한 것은 또 예약하지 않음
      if (seen.fromTop && isRecheck !== true && !endRecheckPending) {
        endRecheckPending = true;
        schedule(() => {
          endRecheckPending = false;
          syncRemovedMembers(true);
        }, END_RECHECK_MS);
      }
      return;
    }

    // 끝에 닿은 상태가 잠시 그대로일 때만 진행 (그 사이 멤버가 더 보이면 처음부터 다시 기다림)
    const now = Date.now();
    const settleMs = collected.fullPages ? AUTO_REMOVE_FULL_PAGES_SETTLE_MS : AUTO_REMOVE_SETTLE_MS;
    if (!seen.endSince || seen.endCount !== seen.handles.size) {
      seen.endSince = now;
      seen.endCount = seen.handles.size;
      schedule(syncRemovedMembers, settleMs + 100);
      return;
    }
    if (now - seen.endSince < settleMs) return;

    const handles = Array.from(seen.handles.values());
    const plan = applyListReplace(listData, seen.listName, handles, listId, { followRename: seen.nameReliable });
    if (!canAutoRemoveMembers(plan)) return;

    const signature = listId + '|' + plan.removed.map(h => h.toLowerCase()).sort().join(',');
    if (signature === lastAutoRemoveSignature) return;
    lastAutoRemoveSignature = signature;

    try {
      const message = {
        action: 'replaceListMembers',
        data: { listName: seen.listName, listId, members: handles, nameReliable: seen.nameReliable, auto: true }
      };
      chrome.runtime.sendMessage(message, (response) => {
        // 실패했으면 다음에 다시 시도할 수 있게
        if (chrome.runtime.lastError || !response || !response.success) lastAutoRemoveSignature = '';
      });
    } catch {
      lastAutoRemoveSignature = '';
      if (!isContextValid()) shutdown();
    }
  }

  // 팝업 [뺀 멤버 정리] 계획: 이번 방문 누적 목록과 저장 데이터를 비교 (저장하지 않음)
  function getReplacePlan() {
    const collected = collectVisibleMembers(true);
    const urlInfo = parseListUrl(location.pathname);
    const seen = urlInfo && seenByList.get(urlInfo.listId);
    if (!seen || seen.handles.size === 0) {
      return {
        success: false,
        message: collected.success ? 'err.replaceMembersOnly' : collected.message
      };
    }

    const handles = Array.from(seen.handles.values());
    const plan = applyListReplace(listData, seen.listName, handles, urlInfo.listId, { followRename: seen.nameReliable });
    if (!plan.success) return plan;
    return {
      success: true,
      listId: urlInfo.listId,
      rawListName: seen.listName,
      nameReliable: seen.nameReliable,
      listName: plan.listName,
      handles,
      seenCount: handles.length,
      previousCount: plan.previousCount,
      added: plan.added,
      removed: plan.removed
    };
  }

  // ==========================================
  // 3-1. [끝까지 스캔]: 멤버 목록을 자동으로 스크롤하며 맨 위부터 끝까지 읽음
  //      (다음에 할 일은 shared/list-page.js 의 nextAutoScanStep 이 정함. 끝나면 팝업이 [뺀 멤버 정리] 미리보기를 띄움)
  // ==========================================

  function isAutoScanHolding(listId) {
    return !!(autoScan && autoScan.listId === listId && (autoScan.state === 'running' || autoScan.state === 'done'));
  }

  function getAutoScanStatus() {
    if (!autoScan) return { success: true, state: 'idle' };
    const seen = seenByList.get(autoScan.listId);
    // 화면에서 읽은 이름이 임시 이름("리스트 (ID)")이어도 저장된 리스트 이름으로 보여 줌
    const listName = resolveListKey(listData, autoScan.listName, autoScan.listId, !!(seen && seen.nameReliable)).key;
    return {
      success: true,
      state: autoScan.state,
      listName,
      seenCount: seen ? seen.handles.size : 0,
      message: autoScan.message || '',
      reported: autoScan.reported === true
    };
  }

  // 사용자가 X 화면을 직접 스크롤하거나 누르면 멈춤 (스캔이 하는 스크롤은 wheel·touch·키·마우스 이벤트를 만들지 않음)
  function onAutoScanUserInput() {
    stopAutoScan('stopped', 'scan.userStopped');
  }
  const AUTO_SCAN_INPUT_EVENTS = ['wheel', 'touchmove', 'keydown', 'mousedown'];
  function addAutoScanInputListeners() {
    AUTO_SCAN_INPUT_EVENTS.forEach(type => window.addEventListener(type, onAutoScanUserInput, { capture: true, passive: true }));
  }
  function removeAutoScanInputListeners() {
    AUTO_SCAN_INPUT_EVENTS.forEach(type => window.removeEventListener(type, onAutoScanUserInput, true));
  }

  // message: 팝업에 보여 줄 안내 (문구 키)
  function stopAutoScan(state, message) {
    if (!autoScan || autoScan.state !== 'running') return;
    autoScan.state = state;
    autoScan.message = message || '';
    removeAutoScanInputListeners();
  }

  // 시작: 멤버 화면(또는 멤버 창)에서만. 맨 위로 올린 뒤 autoScanTick 을 반복
  function startAutoScan() {
    if (autoScan && autoScan.state === 'running') return getAutoScanStatus();
    const collected = collectVisibleMembers(true);
    if (!collected.success) return collected;
    const dialog = getMemberListDialog(document);
    if (!collected.urlInfo.isMembers && !dialog) {
      return { success: false, message: 'scan.membersOnly' };
    }
    const scroller = findMemberListScroller(getMemberContainer(dialog), dialog);
    if (!scroller) return { success: false, message: 'err.noMemberList' };

    autoScan = {
      state: 'running',
      listId: collected.urlInfo.listId,
      listName: collected.listName,
      message: '',
      startedAt: Date.now(),
      scan: {},
      reported: false
    };
    addAutoScanInputListeners();
    scroller.scrollTop = 0;
    schedule(autoScanTick, AUTO_SCAN_TOP_MS);
    return getAutoScanStatus();
  }

  function autoScanTick() {
    if (isShutDown || !autoScan || autoScan.state !== 'running') return;
    const urlInfo = parseListUrl(location.pathname);
    if (!urlInfo || urlInfo.listId !== autoScan.listId) {
      stopAutoScan('stopped', 'scan.navigated');
      return;
    }
    const now = Date.now();
    if (now - autoScan.startedAt > AUTO_SCAN_MAX_MS) {
      stopAutoScan('failed', 'scan.tooLong');
      return;
    }

    const collected = collectVisibleMembers(true);
    const dialog = getMemberListDialog(document);
    const scroller = collected.success && findMemberListScroller(getMemberContainer(dialog), dialog);
    const seen = seenByList.get(autoScan.listId);
    if (!collected.success || !scroller || !seen) {
      stopAutoScan('failed', collected.message || 'scan.listLost');
      return;
    }
    autoScan.listName = collected.listName;

    // 끝으로 보여도 다음 쪽이 늦게 올 수 있으면 자동 정리와 똑같이 더 기다림
    const settleMs = collected.fullPages ? AUTO_REMOVE_FULL_PAGES_SETTLE_MS : AUTO_REMOVE_SETTLE_MS;
    const step = nextAutoScanStep(autoScan.scan, {
      atEnd: collected.atEnd,
      fromTop: seen.fromTop,
      seenCount: seen.handles.size,
      scrollTop: scroller.scrollTop,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight
    }, now, { settleMs });

    if (step === 'scroll') {
      scroller.scrollTop += getAutoScanStep(scroller.clientHeight);
      schedule(autoScanTick, AUTO_SCAN_STEP_MS);
    } else if (step === 'wait') {
      schedule(autoScanTick, AUTO_SCAN_WAIT_MS);
    } else if (step === 'restart') {
      scroller.scrollTop = 0;
      schedule(autoScanTick, AUTO_SCAN_TOP_MS);
    } else if (step === 'done') {
      autoScan.state = 'done';
      removeAutoScanInputListeners();
    } else if (step === 'stuck') {
      stopAutoScan('failed', 'scan.stuck');
    } else {
      stopAutoScan('failed', 'scan.broken');
    }
  }

  // ==========================================
  // 4. 팝업 메시지 처리
  // ==========================================

  // 각 처리 함수는 응답을 나중에 보내면(비동기) true 를 반환
  const messageHandlers = {
    // [⚡ 가져오기]: 지금 화면의 멤버 저장
    scrapeNow(sendResponse) {
      const result = scrapeListMembers(true, saved => sendResponse(saved));
      if (result.pending) return true; // background 저장 결과를 기다린 뒤 응답
      sendResponse(result);
      return false;
    },

    // [끝까지 스캔]: 시작 (바로 응답하고 스캔은 이 탭에서 계속), 진행 상황, 중지, 결과를 보여 줬음 (다시 열 때 또 보여 주지 않음)
    autoScanStart(sendResponse) {
      sendResponse(startAutoScan());
      return false;
    },
    autoScanStatus(sendResponse) {
      sendResponse(getAutoScanStatus());
      return false;
    },
    autoScanStop(sendResponse) {
      stopAutoScan('stopped', 'scan.stoppedKept');
      sendResponse(getAutoScanStatus());
      return false;
    },
    autoScanReported(sendResponse) {
      if (autoScan && autoScan.state !== 'running') autoScan.reported = true;
      sendResponse(getAutoScanStatus());
      return false;
    },

    // [🔄 교체 동기화] 1단계: 미리보기 (몇 명이 삭제/추가되는지)
    replacePreview(sendResponse) {
      const plan = getReplacePlan();
      if (!plan.success) {
        sendResponse(plan);
        return false;
      }
      sendResponse({
        success: true,
        listName: plan.listName,
        seenCount: plan.seenCount,
        previousCount: plan.previousCount,
        added: plan.added,
        removed: plan.removed
      });
      return false;
    },

    // [🔄 교체 동기화] 2단계: 실제 저장 (background 저장 큐에서 처리)
    replaceNow(sendResponse) {
      const plan = getReplacePlan();
      if (!plan.success) {
        sendResponse(plan);
        return false;
      }
      try {
        const message = {
          action: 'replaceListMembers',
          data: { listName: plan.rawListName, listId: plan.listId, members: plan.handles, nameReliable: plan.nameReliable }
        };
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError || !response) {
            sendResponse({ success: false, message: 'err.saveFailedRetry' });
            return;
          }
          sendResponse(response);
        });
      } catch {
        if (!isContextValid()) shutdown();
        sendResponse({ success: false, message: 'err.disconnected' });
        return false;
      }
      return true;
    }
  };

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    const action = request && request.action;
    if (!Object.prototype.hasOwnProperty.call(messageHandlers, action)) return false;
    return messageHandlers[action](sendResponse);
  });

  // ==========================================
  // 5. 타임라인 배지 (그리는 방법은 shared/badges.js 의 renderTweet)
  // ==========================================

  // 모든 트윗에서 배지·강조·흐리게 표시를 지움
  function clearProcessedStyles() {
    document.querySelectorAll(AG_TWEET_SELECTOR).forEach(resetTweetStyle);
  }

  // 바뀐 핸들이 들어 있는 트윗만 초기화 후 다시 처리.
  // 아직 처리한 적이 없는 트윗(첫 리스트를 저장하기 전에 그려진 트윗)은 누구의 트윗인지 기록이 없으므로 함께 처리
  function refreshTweetsByHandles(changedHandles) {
    const changed = new Set(changedHandles);
    const affected = [];
    document.querySelectorAll(AG_TWEET_SELECTOR).forEach((tweet) => {
      if (!tweet.dataset.agProcessed || isTweetAffected(tweet.dataset.agProcessed, changed)) {
        resetTweetStyle(tweet);
        affected.push(tweet);
      }
    });
    if (affected.length > 0) processTimeline(affected);
  }

  // tweets 를 넘기면 그 트윗만, 생략하면 화면의 모든 트윗을 처리
  function processTimeline(tweets) {
    if (isShutDown) return;
    // 저장된 리스트가 없으면 DOM 을 훑을 필요가 없음
    if (Object.keys(handleToListsMap).length === 0) return;
    (tweets || document.querySelectorAll(AG_TWEET_SELECTOR)).forEach(tweet => renderTweet(tweet, handleToListsMap, badgeSettings, displaySettings, uiLanguage));
  }

  // ==========================================
  // 6. 화면 구조 점검 (팝업 경고용)
  // ==========================================

  function saveHealth(area, ok, message, at) {
    const next = { ...storedHealth, [area]: { ok, message, at } };
    storedHealth = next;
    try {
      chrome.storage.local.set({ structureHealth: next }).catch(() => {});
    } catch {
      if (!isContextValid()) shutdown();
    }
  }

  function checkStructureHealth() {
    if (isShutDown) return;
    const urlInfo = parseListUrl(location.pathname);
    const result = diagnoseStructure(document, urlInfo, urlInfo ? getMemberListDialog(document) : null);
    if (!result) return; // 판단할 수 없는 화면

    const now = Date.now();
    // 정상 결과에는 message 가 없으므로(undefined) 항상 문자열로 맞춰 비교
    const message = result.message || '';

    // 새 결과면 기록을 미루고, 결과가 유지되는지 나중에 한 번 더 확인
    const pending = pendingHealth[result.area];
    if (!pending || pending.ok !== result.ok || pending.message !== message) {
      pendingHealth[result.area] = { ok: result.ok, message, firstAt: now };
      schedule(checkStructureHealth, HEALTH_SETTLE_MS + 100);
      return;
    }
    if (now - pending.firstAt < HEALTH_SETTLE_MS) return;

    const stored = storedHealth[result.area];
    const sameAsStored = stored && stored.ok === result.ok && (stored.message || '') === message;
    if (sameAsStored) return;
    // 정상 상태를 처음 확인한 경우(기록 없음)는 굳이 쓰지 않음
    if (!stored && result.ok) return;

    saveHealth(result.area, result.ok, message, now);
  }

  // ==========================================
  // 7. 화면 변화 감지 · 시작
  // ==========================================

  // 추가된 노드에 속한 트윗을 다시 처리할 목록에 모음
  function collectTweets(node) {
    if (needsFullScan || node.nodeType !== 1) return;
    const own = node.closest(AG_TWEET_SELECTOR);
    if (own) pendingTweets.add(own);
    node.querySelectorAll(AG_TWEET_SELECTOR).forEach(t => pendingTweets.add(t));
    if (pendingTweets.size > MAX_PENDING_TWEETS) {
      needsFullScan = true;
      pendingTweets.clear();
    }
  }

  // DOM 변경을 200ms 묶어서: 배지 처리 → 멤버 자동 수집 → 뺀 멤버 자동 정리 → 화면 구조 점검
  const debouncedProcess = debounce(() => {
    if (isShutDown) return;
    if (!isContextValid()) {
      shutdown();
      return;
    }
    if (needsFullScan) {
      needsFullScan = false;
      pendingTweets.clear();
      processTimeline();
    } else if (pendingTweets.size > 0) {
      const batch = Array.from(pendingTweets).filter(t => t.isConnected);
      pendingTweets.clear();
      processTimeline(batch);
    }
    scrapeListMembers(false);
    syncRemovedMembers();
    rememberKnownCells();
    checkStructureHealth();
  }, 200);

  function requestFullScan() {
    needsFullScan = true;
    debouncedProcess();
  }

  // SPA 화면 이동 감지.
  // content script 는 페이지와 분리된 공간에서 실행되어 history.pushState 를 가로챌 수 없으므로,
  // DOM 변경(화면 이동 때 항상 발생)과 popstate 때 URL 을 비교합니다.
  // mutations: MutationObserver 가 알려 준 변화들 (주소와 화면이 한꺼번에 바뀌었을 때 새로 그려진 줄을 가려내는 데 씀)
  function checkUrlChange(mutations) {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    lastSentSignature = '';

    const info = parseListUrl(location.pathname);
    const previous = parseListUrl(lastPath);
    const samePath = location.pathname === lastPath;
    lastPath = location.pathname;
    const sameList = !!(info && info.isMembers && previous && previous.isMembers && previous.listId === info.listId);
    if (info && !samePath && !sameList) {
      navigatedAt = Date.now();
      previousPageName = isNewLayout(document) ? '' : getListNameFromPage(document, info, null);
      rememberLeftover(Array.isArray(mutations) ? mutations : [], !!previous);
    }

    // 다른 화면으로 가면 "이번 방문" 누적 멤버를 비움 (같은 리스트의 멤버 화면에 머무는 경우만 유지)
    for (const id of Array.from(seenByList.keys())) {
      if (!info || info.listId !== id || !info.isMembers) seenByList.delete(id);
    }
    // 멤버 화면을 떠나면 [끝까지 스캔]도 끝냄 (누적 멤버가 비워졌으므로 결과도 버림)
    if (autoScan && (!info || info.listId !== autoScan.listId || !info.isMembers)) {
      stopAutoScan('stopped', 'scan.navigated');
      autoScan = null;
    }

    schedule(requestFullScan, 300);
    schedule(requestFullScan, 1200);
  }

  // 멤버일 수 있는 사용자 줄 (오른쪽 추천 계정 등은 화면을 옮겨도 그대로 남으므로 제외)
  function findCandidateCells(container, dialog) {
    return findUserCells(container).filter(cell => !isExcludedUserCell(cell, dialog));
  }

  function mapCellHandles(cells) {
    return new WeakMap(cells.map(cell => [cell, getHandleFromUserCell(cell)]));
  }

  function getUserListOf(cell) {
    const row = cell.closest(AG_LIST_ROW_SELECTOR);
    return row ? row.parentElement : null;
  }

  function getRowIndexOf(cell) {
    const row = cell.closest('li[data-index]');
    return row ? row.getAttribute('data-index') : null;
  }

  function rememberKnownCells() {
    if (location.href === lastUrl && parseListUrl(location.pathname)) knownCells = mapCellHandles(findCandidateCells(document, null));
  }

  // 주소가 막 바뀐 지금 화면에 있는 사용자 목록을 이전 화면의 것으로 기억 (이번 변화로 새로 그려진 줄은 새 화면의 것이므로 제외).
  // 주소가 바뀌기 전에 본 사람과 달라진 줄이 있으면, X 가 줄을 다시 써서 새 화면을 이미 그린 것이므로 기억하지 않음.
  // fromListScreen: 이전 화면도 리스트 화면이었는지 (같은 모양의 화면이라 X 가 줄과 목록을 그대로 다시 쓸 수 있음)
  function rememberLeftover(mutations, fromListScreen) {
    const added = mutations.flatMap(m => Array.from(m.addedNodes));
    const cells = findCandidateCells(document, null).filter(cell => !added.some(node => node.contains(cell)));
    const isReused = cell => knownCells.has(cell) && knownCells.get(cell) !== getHandleFromUserCell(cell);
    leftover = null;
    if (cells.length === 0 || cells.some(isReused)) return;

    leftover = {
      handles: mapCellHandles(cells),
      lists: new WeakSet(cells.map(getUserListOf).filter(Boolean)),
      rows: new Map(cells.map(cell => [getRowIndexOf(cell), getHandleFromUserCell(cell)])),
      people: new Set(cells.map(getHandleFromUserCell)),
      until: fromListScreen ? Date.now() + LEFTOVER_MAX_MS : Infinity
    };
    // 두 화면에 같은 사람이 있어 새 화면인지 알 수 없던 경우에도 결국 읽도록
    if (fromListScreen) schedule(requestFullScan, LEFTOVER_MAX_MS + 100);
  }

  // 이전 화면의 사용자 목록이 아직 남아 있는지.
  // - 기억한 줄(같은 요소, 또는 같은 목록의 같은 번호)의 사람이 바뀌었으면 새 화면이 나온 것
  // - 기억한 목록에 새로 그려진 줄도 이전 화면의 것으로 봄 (이전 화면이 남은 동안 스크롤되면 아래쪽 사람들이 그려짐)
  // - LEFTOVER_MAX_MS 가 지나면 그때의 줄이 전부 이전 화면의 것일 때만 이전 화면으로 봄 (연결이 느려 새 화면이 아직 안 나옴).
  //   기억한 목록에 새로 그려진 줄은, 번호가 있으면(새 화면) 이전 화면의 것(다른 사람으로 바뀐 줄이 없음을 위에서 확인),
  //   번호가 없으면(예전 화면) 이전 화면에 있던 사람일 때만 이전 화면의 것으로 봄
  function hasLeftoverCells(container, dialog) {
    if (!leftover) return false;
    const { handles, lists, rows, people, until } = leftover;
    const cells = findCandidateCells(container, dialog);
    const isOldList = cell => lists.has(getUserListOf(cell));
    const isNewPerson = (cell) => {
      const handle = getHandleFromUserCell(cell);
      if (handles.has(cell)) return handles.get(cell) !== handle;
      const index = getRowIndexOf(cell);
      return index !== null && isOldList(cell) && rows.has(index) && rows.get(index) !== handle;
    };
    if (cells.some(isNewPerson)) {
      leftover = null;
      return false;
    }
    if (Date.now() < until) return cells.some(cell => handles.has(cell) || isOldList(cell));
    return cells.length > 0 && cells.every(cell => handles.has(cell) ||
      (isOldList(cell) && (getRowIndexOf(cell) !== null || people.has(getHandleFromUserCell(cell)))));
  }

  // MutationObserver 콜백은 비동기라 "처리 중" 표시로는 자기 변경을 걸러낼 수 없으므로,
  // 확장 프로그램이 직접 넣은 배지 노드만 추가된 변경은 무시합니다.
  const observer = new MutationObserver((mutations) => {
    checkUrlChange(mutations);
    let hasRelevantChange = false;
    let hasRemoval = false;
    let hasMemberToggle = false;
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') hasMemberToggle = true;
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1 || isOwnInjectedNode(node)) continue;
        hasRelevantChange = true;
        collectTweets(node);
      }
      if (!hasRemoval) {
        for (const node of mutation.removedNodes) {
          if (node.nodeType !== 1 || isOwnInjectedNode(node)) continue;
          hasRemoval = true;
          break;
        }
      }
    }
    // 관리 창의 [추가]/[삭제]는 줄을 그대로 두고 버튼의 aria-pressed 와 글자만 바꿈 (서버 응답이 느리면 누르고 한참 뒤에 바뀜).
    // 뺀 사람의 줄이 곧 사라질 수도 있으므로 바로 읽어 둠
    if (hasMemberToggle && isMembersScreen()) collectVisibleMembers(false);
    if (hasRelevantChange) {
      sampleMembersWhileScrolling();
      debouncedProcess();
    } else if ((hasRemoval || hasMemberToggle) && isMembersScreen()) {
      // 멤버 화면에서는 줄이 사라지기만 해도(위쪽 줄 정리, 불러오는 표시 제거) 목록 끝인지 다시 확인
      debouncedProcess();
    }
  });

  // 멤버 화면을 스크롤하면 지나가는 멤버를 읽고, 스크롤이 멈춘 뒤 목록 끝인지 확인.
  // (목록 끝에서는 새 줄이 추가되지 않아 MutationObserver 만으로는 알 수 없음. 스크롤 이벤트는 위로 전달되지 않으므로 capture 로 받음)
  function onMemberListScroll() {
    if (isShutDown || !isMembersScreen()) return;
    sampleMembersWhileScrolling();
    debouncedProcess();
  }

  function init() {
    // 이전 버전이 남긴 하단 알림·플로팅 버튼 정리
    document.getElementById('ag-floating-sync-btn')?.remove();
    document.getElementById('ag-toast')?.remove();

    loadData();

    // 늦게 그려지는 화면에 대비해 여러 번 처리
    requestFullScan();
    schedule(requestFullScan, 500);
    schedule(requestFullScan, 1500);
    schedule(requestFullScan, 3000);

    window.addEventListener('popstate', checkUrlChange);
    document.addEventListener('scroll', onMemberListScroll, { capture: true, passive: true });
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });

    console.log('[banmo_tag] Content Script Initialized.');
  }

  init();
})();
