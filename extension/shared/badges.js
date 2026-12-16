// shared/badges.js — 타임라인 배지 (누가 어느 리스트인지 · 글자 스타일 · 트윗에 그리기)
// 팝업의 미리보기도 같은 함수(applyBadgeStyle)를 써서 실제 타임라인과 같은 모양을 보여 줍니다.
// ⚠️ shared/ 파일의 최상위에는 function 선언과 var 만 씁니다 (이유는 shared/base.js 머리말).

// ==========================================
// 규칙 (폰트 · 트윗 선택자 · 배지 수 · 흐리게 할 부분)
// ==========================================

// 배지 글자 스타일: 고를 수 있는 폰트와 화면 표시 이름, 리스트별로 덮어쓸 수 있는 항목
// (표시 이름 중 'font.system' 은 문구 키라 팝업이 언어에 맞게 바꿈. 나머지는 폰트 이름 그대로)
var AG_FONT_FAMILIES = ['system', "'Arial', sans-serif", "'Roboto', sans-serif", "'Noto Sans KR', sans-serif",
  "'Pretendard', sans-serif", 'monospace', "'Georgia', serif"];
var AG_FONT_LABELS = {
  'system': 'font.system',
  "'Arial', sans-serif": 'Arial',
  "'Roboto', sans-serif": 'Roboto',
  "'Noto Sans KR', sans-serif": 'Noto Sans KR',
  "'Pretendard', sans-serif": 'Pretendard',
  'monospace': 'Monospace',
  "'Georgia', serif": 'Georgia'
};
var AG_LIST_STYLE_KEYS = ['textColor', 'fontSize', 'fontFamily'];

// 트윗과 그 안의 작성자 이름 영역 (X 화면 구조에 의존. 바꾸면 tests/fixtures/ 와 shared/health.js 도 함께 봄).
// X 는 계정마다 예전 화면과 새 화면(2026-12, data-testid 가 없음)을 섞어 보여 주므로 둘 다 찾음
var AG_TWEET_SELECTOR = [
  'article[data-testid="tweet"]', // 예전 화면
  '[role="article"][data-navigation-stop]', // 새 화면: 타임라인 · 답글의 트윗
  '[data-navigation-stop]:not([data-href]) > article:not([role])' // 새 화면: 트윗 하나를 연 화면의 그 트윗 (자기 주소 링크가 없음)
].join(', ');
var AG_USER_NAME_SELECTOR = '[data-testid="User-Name"]'; // 예전 화면만. 새 화면은 getTweetAuthors 가 "@핸들" 글자로 찾음
var AG_HANDLE_TEXT_SELECTOR = 'span[dir="ltr"]';
var AG_QUOTE_SELECTOR = '[data-slot="embedded-tweet-frame"]'; // 새 화면의 인용 트윗 카드

// 타임라인 배지 표시 설정 (chrome.storage.local 의 displaySettings, 팝업 [설정] 시트)
//   maxBadges: 이름 옆에 보일 배지 수 (0 = 모두). 넘치면 배지 순서가 뒤인 리스트를 "+N" 하나로 묶음
//   ellipsis: 긴 리스트 이름을 nameWidth 글자 폭에서 말줄임(…)할지. 끄면 이름 줄 폭까지 다 보임
//   nameWidth: 말줄임할 폭 (em, 대략 글자 수)
//   badgeShape: 배지 모서리 'round'(둥글게) | 'square'(각지게)
//   quoteBadges: 인용 트윗 작성자에게도 작은 배지를 붙일지
//   dimLevel: 흐리게 모드 리스트 멤버의 트윗을 얼마나 흐리게 할지 'light' | 'normal' | 'strong'
var AG_DEFAULT_DISPLAY_SETTINGS = { maxBadges: 3, ellipsis: true, nameWidth: 10, badgeShape: 'round', quoteBadges: true, dimLevel: 'normal' };
// 숫자로 적는 설정의 범위 (정수. 팝업 입력란의 min/max 도 이 값)
var AG_DISPLAY_NUMBER_RANGES = { maxBadges: { min: 0, max: 10 }, nameWidth: { min: 4, max: 30 } };
var AG_BADGE_RADII = { round: '12px', square: '4px' };
var AG_DIM_OPACITY = { light: 0.65, normal: 0.45, strong: 0.25 };

// 흐리게 모드에서 흐리게 할 트윗 부분 (프로필 사진·본문·미디어·버튼). 이름과 배지 줄은 또렷하게 둠.
// styles.css 의 [data-ag-dim="body"] 규칙과 같은 목록이어야 합니다 (정적 검사가 확인).
// [data-navigation-stop] 으로 시작하는 것은 새 화면용: 이름은 <span> 안에, 본문 글은 <div> 바로 아래 div[dir="auto"] 에 있음
var AG_DIM_TARGET_SELECTOR = [
  '[data-testid="Tweet-User-Avatar"]', '[data-testid="tweetText"]', '[data-testid="tweetPhoto"]',
  '[data-testid="card.wrapper"]', '[data-testid="videoPlayer"]', '[data-testid="videoComponent"]', '[role="group"]',
  '[data-navigation-stop] img:not(span *)', '[data-navigation-stop] video',
  '[data-navigation-stop] div > div[dir="auto"]',
  '[data-navigation-stop] [id$="-attachments"] > :not([data-slot="embedded-tweet-frame"])'
].join(', ');

// ==========================================
// 핸들 → 소속 리스트
// ==========================================

// 핸들(소문자) → 소속 리스트 정보 배열 (예: '@alice': [{ name: '친구', color, mode }]).
// 배열은 배지 순서(shared/list-data.js sortListsByPriority)대로라, 타임라인 배지와 강조 색이 이 순서를 따름
function buildHandleMap(listData) {
  const map = {};
  sortListsByPriority(listData).forEach((listName) => {
    const info = listData[listName];
    const style = normalizeListStyle(info.style);
    info.members.forEach((handle) => {
      const lower = String(handle).toLowerCase();
      if (!map[lower]) map[lower] = [];
      const entry = { name: listName, color: info.color || AG_DEFAULT_LIST_COLOR, mode: info.mode || 'normal' };
      if (style) entry.style = style;
      map[lower].push(entry);
    });
  });
  return map;
}

// 두 핸들 맵을 비교해 배지 표시가 달라지는 핸들 목록.
// 리스트가 바뀔 때 화면 전체가 아니라 이 핸들이 쓴 트윗만 다시 그리기 위해 사용.
function diffHandleMaps(oldMap, newMap) {
  const a = oldMap || {};
  const b = newMap || {};
  const allHandles = new Set(Object.keys(a).concat(Object.keys(b)));
  const changed = [];
  allHandles.forEach((handle) => {
    if (JSON.stringify(a[handle] || null) !== JSON.stringify(b[handle] || null)) changed.push(handle);
  });
  return changed;
}

// 트윗 처리 서명(dataset.agProcessed = "@a,@b")에 바뀐 핸들이 하나라도 있으면 true
function isTweetAffected(handlesKey, changedHandles) {
  if (!handlesKey) return false;
  const changed = changedHandles instanceof Set ? changedHandles : new Set(changedHandles || []);
  if (changed.size === 0) return false;
  return String(handlesKey).split(',').some(h => h && changed.has(h));
}

// ==========================================
// 글자 스타일 (공통 설정 · 리스트별 설정)
// ==========================================

// 배지에 사용자 스타일 적용 (X 의 CSS 에 덮이지 않도록 CSS 변수 + 인라인 !important)
function applyBadgeStyle(badge, bgColor, settings, isMainAuthor) {
  const s = Object.assign({}, AG_DEFAULT_BADGE_SETTINGS, settings || {});
  const size = (isMainAuthor ? s.fontSize : Math.max(8, s.fontSize - 2)) + 'px';
  const background = bgColor || AG_DEFAULT_LIST_COLOR;
  const style = badge.style;

  style.setProperty('--ag-badge-bg', background);
  style.setProperty('--ag-badge-fg', s.textColor);
  style.setProperty('--ag-badge-fs', size);
  style.setProperty('background-color', background, 'important');
  style.setProperty('color', s.textColor, 'important');
  style.setProperty('font-size', size, 'important');

  if (s.fontFamily && s.fontFamily !== 'system') {
    style.setProperty('--ag-badge-ff', s.fontFamily);
    style.setProperty('font-family', s.fontFamily, 'important');
  } else {
    style.removeProperty('--ag-badge-ff');
    style.removeProperty('font-family');
  }
}

// 리스트별 글자 스타일 검증: 올바른 항목만 남기고, 남는 게 없으면 null
function normalizeListStyle(style) {
  if (!style || typeof style !== 'object') return null;
  const out = {};
  if (isHexColor(style.textColor)) out.textColor = style.textColor;
  const size = parseInt(style.fontSize, 10);
  if (size >= 8 && size <= 20) out.fontSize = size;
  if (AG_FONT_FAMILIES.indexOf(style.fontFamily) !== -1) out.fontFamily = style.fontFamily;
  return Object.keys(out).length > 0 ? out : null;
}

// 실제로 배지에 쓸 글자 스타일 = 기본값 ← 공통 설정 ← 리스트별 설정 (뒤가 앞을 덮어씀)
function getEffectiveBadgeSettings(globalSettings, listStyle) {
  return Object.assign({}, AG_DEFAULT_BADGE_SETTINGS, globalSettings || {}, normalizeListStyle(listStyle) || {});
}

// 공통 배지 설정 검증 (잘못된 값은 기본값으로)
function normalizeBadgeSettings(settings) {
  return Object.assign({}, AG_DEFAULT_BADGE_SETTINGS, normalizeListStyle(settings) || {});
}

// 리스트의 글자 스타일 일부를 바꿈. 값이 null/undefined 인 항목은 지워서 공통 설정을 따르게 함.
// 남는 항목이 없으면 style 자체를 지움. 리스트가 없으면 false
function setListStyle(lists, listName, patch) {
  const list = lists && lists[listName];
  if (!list) return false;
  const next = Object.assign({}, list.style || {});
  Object.keys(patch || {}).forEach((key) => {
    if (AG_LIST_STYLE_KEYS.indexOf(key) === -1) return;
    if (patch[key] === null || patch[key] === undefined) delete next[key];
    else next[key] = patch[key];
  });
  const normalized = normalizeListStyle(next);
  if (normalized) list.style = normalized;
  else delete list.style;
  return true;
}

// 타임라인 배지 표시 설정 검증 (잘못되거나 빠진 값은 기본값으로)
function normalizeDisplaySettings(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const d = AG_DEFAULT_DISPLAY_SETTINGS;
  const has = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
  const inRange = (key) => {
    const r = AG_DISPLAY_NUMBER_RANGES[key];
    return Number.isInteger(s[key]) && s[key] >= r.min && s[key] <= r.max ? s[key] : d[key];
  };
  return {
    maxBadges: inRange('maxBadges'),
    ellipsis: typeof s.ellipsis === 'boolean' ? s.ellipsis : d.ellipsis,
    nameWidth: inRange('nameWidth'),
    badgeShape: has(AG_BADGE_RADII, s.badgeShape) ? s.badgeShape : d.badgeShape,
    quoteBadges: typeof s.quoteBadges === 'boolean' ? s.quoteBadges : d.quoteBadges,
    dimLevel: has(AG_DIM_OPACITY, s.dimLevel) ? s.dimLevel : d.dimLevel
  };
}

// 팝업 입력란에 적은 글자를 숫자 설정값으로 (key: 'maxBadges' | 'nameWidth').
// 숫자(0–9)만 받고, 범위를 넘으면 clamp 가 true 일 때 가장 가까운 값으로 맞추고 아니면 null. 읽을 수 없으면 null
function parseDisplayNumber(key, text, clamp) {
  const range = Object.prototype.hasOwnProperty.call(AG_DISPLAY_NUMBER_RANGES, key) ? AG_DISPLAY_NUMBER_RANGES[key] : null;
  const raw = String(text === undefined || text === null ? '' : text).trim();
  if (!range || !/^\d{1,6}$/.test(raw)) return null;
  const n = parseInt(raw, 10);
  if (n >= range.min && n <= range.max) return n;
  return clamp ? Math.min(range.max, Math.max(range.min, n)) : null;
}

// 배지 묶음의 말줄임 폭과 모서리를 CSS 변수로 넣음 (styles.css 의 .ag-list-badge 가 씀. 팝업 미리보기도 같은 함수)
function applyBadgeLayout(wrapper, displaySettings) {
  const d = normalizeDisplaySettings(displaySettings);
  wrapper.style.setProperty('--ag-badge-max-w', d.ellipsis ? d.nameWidth + 'em' : '100%');
  wrapper.style.setProperty('--ag-badge-radius', AG_BADGE_RADII[d.badgeShape]);
}

// 모든 리스트의 개별 글자 스타일을 지움 (모두 공통 설정을 따르게). 지운 리스트 수 반환
function clearAllListStyles(lists) {
  let cleared = 0;
  Object.keys(lists || {}).forEach((name) => {
    if (lists[name] && lists[name].style) {
      delete lists[name].style;
      cleared++;
    }
  });
  return cleared;
}

// 개별 글자 스타일을 가진 리스트 수
function countListsWithStyle(lists) {
  return Object.keys(lists || {}).filter(name => lists[name] && normalizeListStyle(lists[name].style)).length;
}

// ==========================================
// 트윗에 배지 그리기
// ==========================================

// 트윗 안의 작성자 이름 영역들: [{ element, isMain }]. isMain 은 이 트윗을 쓴 사람, 나머지는 인용된 트윗을 쓴 사람
// - 예전 화면: data-testid="User-Name" 이 화면에 나오는 순서대로이고, 첫 번째가 쓴 사람
// - 새 화면: 이름 영역에 표시가 없어(인용 트윗에는 id 도 링크도 없음) "@핸들" 글자에서 거슬러 올라감.
//   트윗과 인용 카드마다 첫 번째 "@핸들" 만 봄 (그 뒤의 "@핸들" 은 답글 대상이나 본문의 언급)
function getTweetAuthors(tweet) {
  const named = tweet.querySelectorAll(AG_USER_NAME_SELECTOR);
  if (named.length > 0) return Array.from(named, (element, index) => ({ element, isMain: index === 0 }));

  const authors = [];
  const seenCards = new Set();
  tweet.querySelectorAll(AG_HANDLE_TEXT_SELECTOR).forEach((span) => {
    if (!AG_HANDLE_RE.test(span.textContent.trim())) return;
    const card = span.closest(AG_QUOTE_SELECTOR) || tweet;
    if (seenCards.has(card)) return;
    seenCards.add(card);
    const element = getNameAreaFromHandle(span, card);
    if (element) authors.push({ element, isMain: card === tweet });
  });
  return authors;
}

// 새 화면의 "@핸들" 글자를 감싼 이름 영역: <div><span>이름 · 인증 표시</span><span>@핸들</span></div>.
// 자식이 하나뿐인 껍데기를 지나 처음으로 형제(이름)가 있는 곳까지 올라감. card 안에서 못 찾으면 null
function getNameAreaFromHandle(span, card) {
  let el = span;
  while (el.parentElement && el.parentElement !== card) {
    el = el.parentElement;
    if (el.children.length > 1) return el;
  }
  return null;
}

// 배지를 붙일 위치: 이름 링크(<a>)의 부모, 링크가 없으면(인용 트윗 등) 이름 영역의 첫 요소.
// 이름 옆에 소속 회사 배지의 링크(/회사)가 있을 수 있으므로 작성자의 프로필 링크만 봄
function getBadgeAnchor(userInfoDiv) {
  if (!userInfoDiv) return null;
  const author = getHandleFromUserInfo(userInfoDiv);
  const link = Array.from(userInfoDiv.querySelectorAll('a')).find((a) => {
    const handle = getHandleFromProfileHref(a.getAttribute('href'));
    return !author || (handle && '@' + handle.toLowerCase() === author);
  });
  if (link) return link.parentNode;
  return userInfoDiv.firstElementChild || userInfoDiv;
}

// 타임라인 배지 묶기: 앞에서 max 개만 보이고 나머지는 "+N" 하나로 (max 가 0 이면 모두 보임, 없으면 기본값).
// lists 는 배지 순서대로 (buildHandleMap). 같은 이름은 한 번만
function splitTimelineBadges(lists, max) {
  const limit = Number.isInteger(max) && max >= 0 ? max : AG_DEFAULT_DISPLAY_SETTINGS.maxBadges;
  const seen = {};
  const unique = (lists || []).filter((l) => {
    if (!l || seen[l.name]) return false;
    seen[l.name] = true;
    return true;
  });
  if (limit === 0 || unique.length <= limit) return { visible: unique, hidden: [] };
  return { visible: unique.slice(0, limit), hidden: unique.slice(limit) };
}

// 트윗 작성자 이름 영역에서 "@handle"(소문자). 없으면 null
// 표시 이름은 누구나 "@아무개" 로 지을 수 있고, 프로필 링크도 소속 회사 배지의 링크(/회사)일 수 있으므로 한 가지만 믿지 않음:
//   1. "@핸들" 글자와 프로필 링크가 가리키는 사람이 같으면 그 사람
//   2. 링크가 없거나(인용 트윗) 회사 링크뿐이면 "@핸들" 모양인 마지막 글자 (표시 이름 다음에 핸들이 옴)
//   3. 글자가 없으면 첫 프로필 링크
function getHandleFromUserInfo(userInfoDiv) {
  const texts = Array.from(userInfoDiv.querySelectorAll('span'))
    .filter(span => !span.closest('.ag-badges-wrapper')) // 우리가 붙인 배지 글자는 제외
    .map(span => span.textContent.trim().toLowerCase())
    .filter(text => AG_HANDLE_RE.test(text));
  const linked = Array.from(userInfoDiv.querySelectorAll('a[href^="/"]'), a => getHandleFromProfileHref(a.getAttribute('href')))
    .filter(Boolean)
    .map(handle => '@' + handle.toLowerCase());
  return linked.find(handle => texts.indexOf(handle) !== -1) || texts[texts.length - 1] || linked[0] || null;
}

// 이름 영역 옆에 리스트 배지들을 붙임 (이미 붙인 배지는 지우고 새로 그림).
// badgeSettings 는 공통 글자 스타일, displaySettings 는 표시 설정(보일 배지 수 · 말줄임 · 모양),
// lang 은 +N 툴팁의 언어 ('ko' | 'en', 없으면 한국어)
function addBadges(userInfoDiv, lists, isMainAuthor, badgeSettings, displaySettings, lang) {
  const anchor = getBadgeAnchor(userInfoDiv);
  if (!anchor) return;
  const display = normalizeDisplaySettings(displaySettings);

  let wrapper = anchor.querySelector('.ag-badges-wrapper');
  if (!wrapper) {
    wrapper = document.createElement('span');
    wrapper.className = 'ag-badges-wrapper';
    anchor.appendChild(wrapper);
  }
  wrapper.textContent = '';
  applyBadgeLayout(wrapper, display);

  // 배지가 많으면 이름 줄이 여러 줄로 밀리므로, 몇 개만 보이고 나머지는 "+N" 으로 묶음
  const { visible, hidden } = splitTimelineBadges(lists, display.maxBadges);
  visible.forEach((list) => {
    const badge = document.createElement('span');
    // 원 트윗 작성자는 일반 배지, 인용 트윗 등의 작성자는 미니 배지
    badge.className = isMainAuthor ? 'ag-list-badge' : 'ag-list-badge mini-badge';
    badge.textContent = list.name;
    // 긴 이름은 말줄임(…)으로 잘리므로 전체 이름은 툴팁으로
    badge.title = list.name;
    // 글자 스타일: 공통 설정 위에 이 리스트만의 설정(list.style)을 덮어씀
    applyBadgeStyle(badge, list.color, getEffectiveBadgeSettings(badgeSettings, list.style), isMainAuthor);
    wrapper.appendChild(badge);
  });

  if (hidden.length > 0) {
    const all = visible.concat(hidden).map(l => l.name);
    const more = document.createElement('span');
    more.className = isMainAuthor ? 'ag-badge-more' : 'ag-badge-more mini-badge';
    more.textContent = `+${hidden.length}`;
    more.title = translate(lang, 'badge.moreTitle', { count: all.length, names: all.join(', ') });
    more.setAttribute('aria-label', more.title);
    wrapper.appendChild(more);
  }
}

// 트윗에 붙인 배지·테두리·투명도를 지움 (X 가 트윗 DOM 을 다른 트윗에 재사용할 때 대비)
function resetTweetStyle(tweet) {
  delete tweet.dataset.agProcessed;
  delete tweet.dataset.agDim;
  tweet.style.removeProperty('--ag-dim-opacity');
  tweet.style.borderLeft = '';
  tweet.style.opacity = ''; // 이전 버전이 트윗 전체에 넣던 투명도
  tweet.querySelectorAll('.ag-badges-wrapper').forEach(w => w.remove());
}

// 트윗 하나 처리: 작성자(와 인용된 작성자)마다 배지, 원 작성자의 리스트 모드로 강조/흐리게.
// handleMap 은 buildHandleMap 의 결과, badgeSettings 는 공통 글자 스타일, displaySettings 는 표시 설정, lang 은 +N 툴팁의 언어
function renderTweet(tweet, handleMap, badgeSettings, displaySettings, lang) {
  const authors = getTweetAuthors(tweet);
  if (authors.length === 0) return;
  const display = normalizeDisplaySettings(displaySettings);

  // X 가 가상 스크롤로 트윗 DOM 을 다른 작성자 트윗에 재사용해도, 작성자 핸들 서명이 다르면 초기화 후 다시 그림
  const handles = authors.map(author => getHandleFromUserInfo(author.element));
  const handlesKey = handles.map(h => h || '').join(',') || 'none';
  // 작성자가 같아도 X 가 이름 줄만 새로 그리면(방송 중 표시가 붙을 때 등) 배지가 함께 사라지므로, 있어야 할 배지가 모두 있을 때만 건너뜀
  const hasAllBadges = authors.every(({ element, isMain }, index) =>
    !handleMap[handles[index]] || (!isMain && !display.quoteBadges) || element.querySelector('.ag-badges-wrapper') !== null);
  if (tweet.dataset.agProcessed === handlesKey && hasAllBadges) return;
  if (tweet.dataset.agProcessed) resetTweetStyle(tweet);

  let highlightColor = '';
  let shouldDim = false;

  authors.forEach(({ element, isMain }, index) => {
    const handle = handles[index];
    const lists = handle && handleMap[handle];
    if (!lists) return;

    if (isMain) {
      lists.forEach((list) => {
        // 여러 강조 리스트에 속하면 배지 순서가 가장 앞인 리스트의 색상 사용
        if (list.mode === 'highlight' && !highlightColor) highlightColor = list.color;
        else if (list.mode === 'dim') shouldDim = true;
      });
    }
    // 인용 트윗 작성자 배지는 설정에서 끌 수 있음
    if (isMain || display.quoteBadges) addBadges(element, lists, isMain, badgeSettings, display, lang);
  });

  // 강조가 흐리게보다 우선
  if (highlightColor) {
    tweet.style.borderLeft = `4px solid ${highlightColor}`;
  } else if (shouldDim) {
    // 본문·사진·버튼만 흐리게 하고 이름과 배지는 또렷하게 (styles.css).
    // 흐리게 할 부분을 찾지 못하면(X 화면 구조 변경 등) 예전처럼 트윗 전체를 흐리게
    tweet.dataset.agDim = tweet.querySelector(AG_DIM_TARGET_SELECTOR) ? 'body' : 'all';
    tweet.style.setProperty('--ag-dim-opacity', String(AG_DIM_OPACITY[display.dimLevel]));
  }

  tweet.dataset.agProcessed = handlesKey;
}

// 확장 프로그램이 직접 넣은 배지 노드인지 (MutationObserver 가 자기 변경에 반응하지 않도록)
function isOwnInjectedNode(node) {
  if (!node || node.nodeType !== 1) return false;
  const cls = node.classList;
  return !!cls && (cls.contains('ag-badges-wrapper') || cls.contains('ag-list-badge') || cls.contains('ag-badge-more'));
}
