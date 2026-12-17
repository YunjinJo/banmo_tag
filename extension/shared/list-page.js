// shared/list-page.js — X 리스트 화면 읽기 (주소 · 수집해도 되는 화면인지 · 리스트 이름 · 멤버)
// X 의 화면 구조(data-testid 등)에 의존하는 부분입니다. 선택자를 바꾸면 tests/fixtures/ 와 shared/health.js 도 함께 봅니다.
// X 는 계정마다 예전 화면과 새 화면(2026-12)을 섞어 보여 주므로 둘 다 읽습니다.
//   예전 화면: data-testid 가 있고, 멤버 화면은 "리스트 멤버" 창. 목록은 cellInnerDiv 줄(부모에 min-height)
//   새 화면  : data-testid 가 없고, 멤버 화면은 보통 화면(내 리스트는 멤버 · 추천 탭이 있는 관리 창). 목록은 ul > li[data-index] (ul 에 height)
// ⚠️ shared/ 파일의 최상위에는 function 선언과 var 만 씁니다 (이유는 shared/base.js 머리말).

// ==========================================
// 규칙 (탭 이름 · 경로 · 추천 영역 표기)
// ==========================================

// 리스트 화면의 탭 이름 (getActiveTabText 가 "멤버 (22)" 의 멤버 수를 뗀 글자와 비교)
var AG_MEMBER_TAB_NAMES = ['구성원', '멤버', 'Members'];
var AG_SUGGESTED_TAB_NAMES = ['추천', '추천됨', 'Suggested'];

// 사용자 한 명의 칸: 예전 화면은 UserCell, 새 화면은 목록 줄 바로 아래의 프로필 링크 상자 (findUserCells 가 씀)
var AG_USER_CELL_SELECTOR = '[data-testid="UserCell"], li[data-index] > [role="link"][data-navigation-stop][data-href]';
// 그 칸이 들어 있는 가상 스크롤 목록의 줄
var AG_LIST_ROW_SELECTOR = 'div[data-testid="cellInnerDiv"], li[data-index]';
// 새 화면에만 있는 표시 (html 의 속성은 내용을 불러오기 전부터 있음)
var AG_NEW_LAYOUT_SELECTOR = 'html[data-app-version], [data-app-frame], [data-top-chrome]';

// 새 화면이 멤버를 한 번에 불러오는 수
var AG_NEW_LIST_PAGE_SIZE = 20;

// "/user/lists/..." 형식에서 user 자리에 올 수 없는 경로
var AG_NON_USER_LIST_PATHS = ['i', 'lists', 'home', 'explore', 'notifications', 'messages'];

// 멤버 셀의 링크 중 사용자 프로필이 아닌 경로 (멤버 추출 시 건너뜀)
var AG_MEMBER_LINK_IGNORE = ['home', 'explore', 'notifications', 'messages', 'lists', 'bookmarks', 'settings', 'i'];

// 추천 영역 제목/aria-label (전체 일치로 비교)
var AG_RECO_LABELS = ['팔로우 추천', 'Who to follow', '추천 사용자', '추천', 'Suggested', 'Connect',
  '팔로우할 만한 계정', '회원님을 위한 추천', 'You might like'];

// 팝업 [가져오기]가 동작하는 탭 주소
var AG_X_URL_RE = /^https?:\/\/([^\/]+\.)?(x|twitter)\.com\//;

// 구간 제목으로 보는 요소
var AG_HEADING_SELECTOR = 'h1, h2, h3, [role="heading"]';

// ==========================================
// 주소 · 수집 정책
// ==========================================

// 리스트 주소 분석. 전체 URL 과 pathname 모두 지원.
//   /i/lists/:id[/하위 화면]  또는  /:user/lists/:slug[/하위 화면]
//   하위 화면: members(멤버. 새 화면의 관리 창은 members/suggested), followers · subscribers(팔로워), info(정보 수정) 등
// 반환: { listId, isMembers, isFollowers, isMain } 또는 리스트 주소가 아니면 null
function parseListUrl(pathnameOrUrl) {
  const path = String(pathnameOrUrl || '')
    .replace(/^https?:\/\/[^\/]+/i, '')
    .split(/[?#]/)[0]
    .replace(/\/+$/, '');

  const toListInfo = (listId, subpage) => ({
    listId,
    isMembers: subpage === 'members',
    isFollowers: subpage === 'followers' || subpage === 'subscribers',
    isMain: !subpage
  });

  const byId = path.match(/^\/i\/lists\/([^\/]+)(?:\/([^\/]+))?/);
  if (byId) return toListInfo(byId[1], byId[2]);

  const byUser = path.match(/^\/([^\/]+)\/lists\/([^\/]+)(?:\/([^\/]+))?/);
  if (byUser && AG_NON_USER_LIST_PATHS.indexOf(byUser[1]) === -1) return toListInfo(byUser[2], byUser[3]);

  return null;
}

// 새 화면(2026-12)인지
function isNewLayout(root) {
  return !!(root && root.querySelector && root.querySelector(AG_NEW_LAYOUT_SELECTOR));
}

// 화면의 본문 영역. 없으면 null (예전 화면은 사이드바를 뺀 primaryColumn)
function getPageColumn(root) {
  if (!root || !root.querySelector) return null;
  return root.querySelector('[data-testid="primaryColumn"]') || root.querySelector('main');
}

// 탭의 글자에서 이름만. 새 화면은 멤버 수가 붙고 같은 글자가 두 번 들어 있음 (굵은 글자 자리 잡기용): "멤버 (22)멤버 (22)" → "멤버"
function getTabName(tab) {
  let text = tab.textContent.trim();
  const half = text.length / 2;
  if (text && text.slice(0, half) === text.slice(half)) text = text.slice(0, half);
  return text.replace(/\s*\([^()]*\)$/, '').trim();
}

// 선택된 탭의 이름 ("구성원" / "추천" 등). 탭이 없으면 null
function getActiveTabText(root) {
  if (!root || !root.querySelector) return null;
  const tab = root.querySelector('[role="tab"][aria-selected="true"]');
  return tab ? getTabName(tab) : null;
}

// 지금 화면에서 멤버를 수집하면 안 되는 이유 (안내 문구 키, shared/i18n.js). 수집해도 되면 null
// - 리스트 주소가 아님 (좋아요/재게시 목록 등 무관한 창 배제)
// - 리스트 팔로워 화면 (팔로워는 멤버가 아님)
// - "추천" 탭 (멤버가 아닌 추천 계정)
// - 자동 수집은 멤버 화면(또는 멤버 창)에서, 탭이 있다면 "구성원" 탭일 때만
function getScrapeBlockReason(urlInfo, root, dialog, isManual) {
  if (!urlInfo) return 'err.notListPage';
  if (urlInfo.isFollowers) return 'err.followers';

  const activeTab = getActiveTabText(root);
  if (activeTab && AG_SUGGESTED_TAB_NAMES.indexOf(activeTab) !== -1) {
    return 'err.suggestedTab';
  }

  if (!isManual) {
    if (!urlInfo.isMembers && !dialog) return 'err.autoMembersOnly';
    if (activeTab && AG_MEMBER_TAB_NAMES.indexOf(activeTab) === -1) return 'err.autoMembersTabOnly';
  }
  return null;
}

// 팝업 [가져오기] 대상 탭 검사. 문제가 없으면 null, 있으면 안내 문구 키.
// tabs 권한이 없어서 X 가 아닌 탭은 url 이 비어 있음 → "X 페이지가 아님"으로 안내
function getSyncTabError(tab) {
  if (!tab || tab.id === undefined || tab.id === null) return 'err.noActiveTab';
  if (!tab.url || !AG_X_URL_RE.test(tab.url)) return 'err.notXTab';
  return null;
}

// ==========================================
// 리스트 이름 읽기
// ==========================================

// 화면(root = document)에 떠 있는 리스트 멤버 창(모달). 없으면 null
function getMemberListDialog(root) {
  for (const dialog of root.querySelectorAll('div[role="dialog"]')) {
    const heading = dialog.querySelector('h2, h1, [role="heading"]');
    const headingText = heading ? heading.textContent : '';
    const looksLikeMemberDialog =
      headingText.includes('멤버') ||
      headingText.includes('구성원') ||
      headingText.includes('Member') ||
      dialog.querySelector('[data-testid="UserCell"]') !== null ||
      isNewMemberDialog(dialog);
    if (looksLikeMemberDialog) return dialog;
  }
  return null;
}

// 새 화면의 멤버 관리 창인지: 제목이 "내 리스트에 추가하기" 라 제목으로는 알 수 없으므로, 멤버 탭이나 [추가]/[삭제] 버튼이 있는 사용자 줄로 확인
function isNewMemberDialog(dialog) {
  const hasMemberTab = Array.from(dialog.querySelectorAll('[role="tab"]'))
    .some(tab => AG_MEMBER_TAB_NAMES.indexOf(getTabName(tab)) !== -1);
  return hasMemberTab || findUserCells(dialog).some(cell => cell.querySelector('button[aria-pressed]') !== null);
}

// 본문이 이 리스트의 첫 화면(리스트 트윗이 보이는 화면)인지.
// 리스트 화면의 머리말에는 그 리스트의 멤버 · 팔로워 화면 링크("64 멤버", "2.6천 팔로워")가 있으므로,
// 본문에 이 리스트의 그런 링크가 있으면 리스트 화면으로 봄 (트윗 속 링크는 다른 화면에도 있을 수 있으므로 보지 않음)
function isListPageColumn(column, urlInfo) {
  if (!column || !urlInfo || !urlInfo.listId) return false;
  return Array.from(column.querySelectorAll('a[href]')).some((a) => {
    if (a.closest('article')) return false;
    const info = parseListUrl(a.getAttribute('href'));
    return !!info && info.listId === urlInfo.listId && (info.isMembers || info.isFollowers);
  });
}

// 멤버 창 뒤의 배경 화면이 바로 이 리스트의 화면인지 (리스트 화면에서 [멤버]를 눌러 창을 연 경우).
// 멤버 화면 주소로 바로 들어가 홈 타임라인이 깔린 경우에는 false
function isListPageBehindDialog(root, urlInfo, dialog) {
  if (!dialog) return false;
  const column = getPageColumn(root);
  if (!column || dialog.contains(column)) return false;
  return isListPageColumn(column, urlInfo);
}

// 요소들의 글자를 정제해 처음으로 나오는 올바른 리스트 이름
function firstValidCleanName(elements, skipRaw) {
  for (const el of elements) {
    const raw = el.textContent.trim();
    if (skipRaw && skipRaw(raw)) continue;
    const name = cleanListName(raw);
    if (isValidListName(name)) return name;
  }
  return '';
}

function isRecommendationTitle(text) {
  return text.includes('팔로우 추천') || text.includes('Who to follow');
}

// 리스트 이름을 찾는 곳 (위에서부터 차례로 시도). find 는 { root, urlInfo, dialog, cacheKey, cache } 를 받음.
// reliable: false 인 곳(표시 이름 등 엉뚱한 글자일 수 있음)에서 찾은 이름은 세션 캐시에 저장하지 않음
// behindDialog: true 인 곳은 멤버 창 뒤의 배경 화면을 읽으므로, 멤버 창이 떠 있으면 건너뜀.
//   멤버 화면 주소로 바로 들어가면 X 는 홈 타임라인 등 다른 화면을 배경으로 깔고 그 위에 멤버 창을 띄워서,
//   배경의 "내 홈 타임라인" 같은 제목을 리스트 이름으로 잘못 읽게 됨.
//   단, 리스트 화면에서 [멤버]를 눌러 창을 열었으면 배경이 바로 그 리스트 화면이라(isListPageBehindDialog) 읽음
// layout: 'old'(예전 화면) | 'new'(새 화면)인 곳은 그 화면에서만 읽음. 새 화면의 멤버 · 팔로워 화면과 관리 창에는 리스트 이름이 없고,
//   창 제목("내 리스트에 추가하기")이나 탭 제목("X에서 @owner/이름")을 이름으로 잘못 읽을 수 있음
var AG_LIST_NAME_SOURCES = [
  {
    // 새 화면: 리스트 첫 화면의 제목. 본문이 이 리스트의 첫 화면인지 확인하고 읽음 (화면을 옮기는 순간 이전 화면이 남아 있을 수 있음)
    layout: 'new',
    reliable: true,
    find: ({ root, urlInfo }) => {
      if (!isListPageColumn(getPageColumn(root), urlInfo)) return '';
      // 상단 바(화면 위에 고정)에는 이전 화면의 제목이 남아 있을 수 있으므로, 본문 제목이 있으면(비어 있거나 "Home" 같은 화면 단어여도) 그것만 봄
      const titles = root.querySelectorAll('main h1');
      return firstValidCleanName(titles.length > 0 ? titles : root.querySelectorAll('[data-top-chrome] h2'));
    }
  },
  {
    // 1. 멤버 창의 제목
    layout: 'old',
    reliable: true,
    find: ({ dialog }) => (dialog ? firstValidCleanName(dialog.querySelectorAll('h2, h1, [role="heading"]')) : '')
  },
  {
    // 2. 본문 제목 (멤버 창이 없을 때 가장 믿을 만함)
    layout: 'old',
    reliable: true,
    behindDialog: true,
    find: ({ root }) => firstValidCleanName(
      root.querySelectorAll('[data-testid="primaryColumn"] h2, main h2, h1[role="heading"]'),
      isRecommendationTitle
    )
  },
  {
    // 3. 리스트 메인 화면에서 저장해 둔 이름 (멤버 화면 등 하위 화면에서만).
    // 그 뒤에 X 에서 이름이 바뀌어 다른 탭이 새 이름을 저장했을 수 있으므로, 임시 이름은 채우지만 저장된 실제 이름은 바꾸지 않음
    reliable: false,
    find: ({ urlInfo, cacheKey, cache }) => {
      if (!cache || !cacheKey || urlInfo.isMain) return '';
      const cached = cache.get(cacheKey);
      return cached && isValidListName(cached) ? cached : '';
    }
  },
  {
    // 4. 브라우저 탭 제목 (" - " 로 자르지 않고 시스템 문구만 지워 "AI - 연구자" 같은 이름 보존)
    layout: 'old',
    reliable: true,
    behindDialog: true,
    find: ({ root }) => {
      const name = cleanListName(root.title || '');
      return isValidListName(name) ? name : '';
    }
  },
  {
    // 5. 상단 바의 짧은 글자
    layout: 'old',
    reliable: false,
    behindDialog: true,
    find: ({ root }) => {
      const topNavBar = root.querySelector('[data-testid="TopNavBar"], header[role="banner"]');
      if (!topNavBar) return '';
      for (const el of topNavBar.querySelectorAll('span, div[dir="auto"]')) {
        const text = el.textContent.trim();
        const usable = text && text.length < 50 && isValidListName(text) &&
          !text.includes('팔로우 추천') && !text.includes('뒤로') &&
          !text.includes('Back') && !text.startsWith('@');
        if (usable) return text;
      }
      return '';
    }
  }
];

// 화면(root = document)에서 순수한 리스트 이름 읽기. 못 찾으면 "리스트 (ID)" 임시 이름.
// cache: 리스트 메인 화면에서 읽은 이름을 멤버 화면에서 다시 쓰려고 적어 두는 곳 { get(key), set(key, value) }
//        (content.js 는 sessionStorage 를 넘김. 생략하면 기억하지 않음)
// info: 객체를 넘기면 info.reliable 에 "믿을 만한 곳에서 읽은 실제 이름인지"를 적어 줌
//       (임시 이름이나 상단 바의 짧은 글자면 false. 저장된 리스트 이름을 이 이름으로 바꿔도 되는지 판단할 때 씀)
function getListNameFromPage(root, urlInfo, dialog, cache, info) {
  const cacheKey = urlInfo && urlInfo.listId ? 'ag_list_name_' + urlInfo.listId : null;
  const context = { root, urlInfo, dialog, cacheKey, cache };
  // 멤버 창 뒤가 이 리스트의 화면이면 배경의 제목·탭 제목도 이 리스트의 이름
  const skipBackground = !!dialog && !isListPageBehindDialog(root, urlInfo, dialog);
  const layout = isNewLayout(root) ? 'new' : 'old';

  let candidate = '';
  let reliable = true;
  for (const source of AG_LIST_NAME_SOURCES) {
    if (source.layout && source.layout !== layout) continue;
    if (skipBackground && source.behindDialog) continue;
    candidate = source.find(context);
    if (candidate) {
      reliable = source.reliable;
      break;
    }
  }

  const idFallback = urlInfo && urlInfo.listId ? '리스트 (' + urlInfo.listId + ')' : 'Unknown List';
  let finalName = cleanListName(candidate || idFallback);
  if (isSystemListName(finalName)) finalName = idFallback;

  // 믿을 만한 곳에서 찾은 실제 이름만 캐시 (임시 이름은 캐시하지 않음)
  const isRealName = reliable && finalName !== 'Unknown List' && !isFallbackListName(finalName);
  if (cache && cacheKey && isRealName) cache.set(cacheKey, finalName);
  if (info) info.reliable = isRealName;
  return finalName;
}

// ==========================================
// 멤버 추출
// ==========================================

// 제목/aria-label 이 "추천 영역" 표기인지.
// 부분 문자열이 아니라 전체 일치로 비교해 "추천 작가", "Connected" 같은 실제 이름은 오탐하지 않음.
// "타임라인: 팔로우 추천" 처럼 콜론 접두사가 있으면 마지막 부분만 비교.
function isRecoLabel(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return false;
  const last = trimmed.split(':').pop().trim().toLowerCase();
  return AG_RECO_LABELS.some(label => label.toLowerCase() === last);
}

// 컨테이너 안의 사용자 칸들 (예전 화면의 UserCell, 새 화면의 목록 줄). 새 화면에서 프로필이 아닌 줄(트윗, 다른 화면 링크)은 제외
function findUserCells(container) {
  if (!container || !container.querySelectorAll) return [];
  return Array.from(container.querySelectorAll(AG_USER_CELL_SELECTOR))
    .filter(cell => !cell.hasAttribute('data-href') || getHandleFromUserCell(cell) !== null);
}

// 가상 스크롤 목록에서 셀 앞쪽의 가장 가까운 구간 제목 (없으면 null).
// 목록 전체가 아니라 "이 셀이 속한 구간"의 제목만 보므로, 아래쪽 추천 블록이 위쪽 멤버를 지우지 않음.
function getPrecedingSectionHeading(cell) {
  const inner = cell.closest(AG_LIST_ROW_SELECTOR);
  if (!inner) return null;
  for (let sib = inner.previousElementSibling; sib; sib = sib.previousElementSibling) {
    const heading = sib.matches(AG_HEADING_SELECTOR) ? sib : sib.querySelector(AG_HEADING_SELECTOR);
    if (heading) return heading.textContent.trim();
  }
  return null;
}

// section 안에서 셀보다 앞에 있는 마지막 제목 (가상 스크롤 셀이 아닌 구조용)
function getLastHeadingBefore(section, cell) {
  let lastBefore = null;
  section.querySelectorAll(AG_HEADING_SELECTOR).forEach((heading) => {
    // DOCUMENT_POSITION_FOLLOWING(4): cell 이 제목보다 뒤에 있음
    if (heading.compareDocumentPosition(cell) & 4) lastBefore = heading;
  });
  return lastBefore;
}

// 멤버가 아닌 셀(추천 계정, 멤버 창 뒤쪽 화면, 사이드바)이면 true
function isExcludedUserCell(cell, dialog) {
  // 1. 멤버 창이 열려 있으면 창 밖(뒤쪽 화면/사이드바)의 셀은 제외
  if (dialog && !dialog.contains(cell)) return true;

  // 2. 오른쪽 사이드바
  if (cell.closest('[data-testid="sidebarColumn"]') || cell.closest('aside')) return true;

  // 3. 부모 중 aria-label 이 추천 영역 표기인 컨테이너 (멤버 창 밖으로는 올라가지 않음)
  for (let el = cell.parentElement; el; el = el.parentElement) {
    if (el.hasAttribute && el.hasAttribute('aria-label') && isRecoLabel(el.getAttribute('aria-label'))) return true;
    if (dialog && el === dialog) break;
  }

  // 4. 멤버 창 안에서 "추천" 탭이 선택된 경우, 새 화면의 관리 창에서 아직 멤버가 아닌 줄 ([추가] 버튼. 멤버는 [삭제] 버튼이 눌린 상태)
  if (dialog) {
    if (AG_SUGGESTED_TAB_NAMES.indexOf(getActiveTabText(dialog)) !== -1) return true;
    if (cell.hasAttribute('data-href') && cell.querySelector('button[aria-pressed="false"]')) return true;
  }

  // 5. 셀 바로 앞 구간 제목이 "팔로우 추천" 등
  if (isRecoLabel(getPrecedingSectionHeading(cell))) return true;

  // 6. 가상 스크롤 셀이 아니거나 새 화면이면(구간 제목이 목록 ul 밖에 있음): 감싼 section 에서 셀 앞의 마지막 제목이 추천 영역
  if (!cell.closest(AG_LIST_ROW_SELECTOR) || cell.closest('li[data-index]')) {
    const section = cell.closest('section');
    if (section && (!dialog || dialog.contains(section))) {
      const heading = getLastHeadingBefore(section, cell);
      if (heading && isRecoLabel(heading.textContent)) return true;
    }
  }
  return false;
}

// 새 화면의 관리 창에서 멤버가 아니라고 표시된 사람들 ([추가] 버튼이 있는 줄). 방금 뺀 사람은 "멤버" 탭에 이 상태로 남아 있음
function getNonMemberHandles(dialog) {
  if (!dialog) return [];
  return findUserCells(dialog)
    .filter(cell => cell.hasAttribute('data-href') && cell.querySelector('button[aria-pressed="false"]'))
    .map(getHandleFromUserCell)
    .filter(Boolean);
}

// 셀 하나에서 멤버 핸들("@handle") 찾기: 프로필 링크 → 없으면 "@handle" 글자.
// 새 화면은 칸 자체의 data-href 만 봄 (소개 글에 다른 사람의 프로필 링크가 들어 있을 수 있음)
function getHandleFromUserCell(cell) {
  if (cell.hasAttribute('data-href')) {
    const handle = getHandleFromProfileHref(cell.getAttribute('data-href'));
    return handle && AG_MEMBER_LINK_IGNORE.indexOf(handle.toLowerCase()) === -1 ? '@' + handle : null;
  }
  for (const link of cell.querySelectorAll('a[role="link"], a[href^="/"]')) {
    const handle = getHandleFromProfileHref(link.getAttribute('href'));
    if (handle && AG_MEMBER_LINK_IGNORE.indexOf(handle.toLowerCase()) === -1) return '@' + handle;
  }
  for (const el of cell.querySelectorAll('span, div')) {
    const match = el.textContent.trim().match(/^@([A-Za-z0-9_]{1,15})$/);
    if (match) return '@' + match[1];
  }
  return null;
}

// ==========================================
// 멤버 목록을 처음부터 끝까지 봤는지 (자동으로 뺀 멤버를 정리해도 되는지 판단)
// ==========================================

// X 의 가상 스크롤 줄 위치: style 의 translateY(…px) 값. 읽을 수 없으면 null
function getCellOffsetY(cell) {
  const match = /translateY\((-?[\d.]+)px\)/.exec((cell && cell.style && cell.style.transform) || '');
  return match ? parseFloat(match[1]) : null;
}

// el 이 화면에서 실제로 보일 수 있는 세로 범위 { top, bottom } (뷰포트와, 넘치는 부분을 가리는 부모들로 잘라낸 범위)
function getVisibleBounds(el) {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  let top = 0;
  let bottom = view.innerHeight;
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    // html·body 의 overflow 는 창(뷰포트)에 적용됨. 창을 스크롤하면 이 상자들은 화면 밖으로 밀려나므로 자르는 데 쓰지 않음
    // (X 는 html 에 overflow-y: scroll 을 씀. 좁은 창에서는 멤버 화면이 창 전체로 스크롤됨)
    if (parent === doc.documentElement || parent === doc.body) continue;
    if (view.getComputedStyle(parent).overflowY === 'visible') continue;
    const rect = parent.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
  }
  return { top, bottom };
}

// 지금 화면에 그려진 멤버 목록 구간이 목록의 맨 위/맨 끝에 닿아 있는지 읽음. 반환: { atTop, atEnd } (새 화면은 fullPages · rows 도)
// X 는 화면 근처의 줄만 그리며(가상 스크롤), 각 줄을 translateY 로 배치하고 줄들의 부모에 불러온 목록 전체 높이(min-height)를 적어 둠.
// - atTop: 그려진 첫 줄이 목록의 첫 줄 (translateY 0. translateY 를 쓰지 않는 구조면 첫 줄의 위쪽이 화면에 보일 때)
// - atEnd: 그려진 마지막 줄이 목록의 마지막 줄 (마지막 줄의 아래쪽이 목록 전체 높이에 닿았거나 화면에 보임),
//          더 불러오는 중이 아니고(progressbar 없음), 마지막 멤버 뒤에 [다시 시도] 같은 버튼이 없음(불러오기에 실패한 상태일 수 있음)
// 새 화면(ul > li[data-index])은 readNewMemberListWindow 가 읽음.
// 판단할 수 없는 구조면 둘 다 false → 자동 정리를 하지 않음
function readMemberListWindow(container, dialog) {
  const none = { atTop: false, atEnd: false };
  if (!container) return none;

  // 멤버 줄들의 부모 (멤버가 여러 목록에 흩어져 있으면 판단하지 않음)
  let wrapper = null;
  let lastMemberRow = null;
  for (const cell of findUserCells(container)) {
    if (isExcludedUserCell(cell, dialog || null)) continue;
    const row = cell.closest(AG_LIST_ROW_SELECTOR) || cell;
    if (!row.parentElement || (wrapper && row.parentElement !== wrapper)) return none;
    wrapper = row.parentElement;
    lastMemberRow = row;
  }
  if (!wrapper) return none;
  if (lastMemberRow.matches('li[data-index]')) return readNewMemberListWindow(wrapper);

  const rows = Array.from(wrapper.children);
  const firstRow = rows[0];
  const lastRow = rows[rows.length - 1];
  const bounds = getVisibleBounds(firstRow);
  const firstRect = firstRow.getBoundingClientRect();
  const lastRect = lastRow.getBoundingClientRect();

  const firstY = getCellOffsetY(firstRow);
  const atTop = firstY !== null ? firstY === 0 : firstRect.top >= bounds.top - 1;

  const lastY = getCellOffsetY(lastRow);
  const totalHeight = parseFloat(wrapper.style.minHeight);
  const reachedTotalHeight = lastY !== null && totalHeight > 0 && lastY + lastRect.height >= totalHeight - 2;
  const lastRowVisible = lastRect.height > 0 && lastRect.bottom <= bounds.bottom + 1 && lastRect.bottom > bounds.top;
  let atEnd = (reachedTotalHeight || lastRowVisible) && !wrapper.querySelector('[role="progressbar"]');
  for (let row = lastMemberRow.nextElementSibling; atEnd && row; row = row.nextElementSibling) {
    const strayButton = Array.from(row.querySelectorAll('button, [role="button"]'))
      .some(btn => !btn.closest('[data-testid="UserCell"]'));
    if (strayButton || row.matches('button, [role="button"]')) atEnd = false;
  }
  return { atTop, atEnd };
}

// 새 화면의 멤버 목록(ul)에서 그려진 구간이 맨 위/맨 끝인지. 예전 화면과 다른 점:
// - ul 의 height 는 "불러온 줄"까지의 높이라, 마지막 줄이 거기에 닿아도 아직 안 불러온 멤버가 있을 수 있음 (한 번에 20명씩 불러옴)
// - "불러오는 중" 표시가 목록 안이 아니라 ul 바로 뒤에 나타남. 다 불러왔으면 ul 뒤에 아무것도 없음
// - 볼 수 없는 계정(정지 등)은 내용도 높이도 없는 빈 줄(li)로 남음 → 맨 뒤의 빈 줄은 건너뛰고 그 앞의 줄로 판단.
//   빈 줄이 자리를 차지하고 있으면(다음 줄이 그만큼 아래에 있음) 아직 그려지지 않은 멤버일 수 있으므로 읽지 못한 줄로 봄
// → 마지막 줄이 ul 의 높이에 닿고 + 그 줄의 아래쪽이 화면에 보이고(안 불러온 멤버가 있으면 이때 더 불러옴) + ul 뒤에 보이는 것이 없을 때만 끝
// 끝으로 보이지만 불러온 줄이 20의 배수면 fullPages: true. X 가 목록을 새로 고치는 동안에는 아무 표시 없이 다음 20명을 늦게
// 불러올 수 있어, 저장된 멤버를 지우기 전에 더 오래 기다림 (content.js syncRemovedMembers)
// rows: { read: 사람을 읽은 줄(과 높이 없는 빈 줄)의 data-index 들, last: 그려진 마지막 줄의 data-index } → trackMemberListProgress 가 빠진 줄을 찾는 데 씀
function readNewMemberListWindow(list) {
  const indexOf = row => Number(row.getAttribute('data-index'));
  const rows = Array.from(list.children).filter(row => row.matches('li[data-index]')).sort((a, b) => indexOf(a) - indexOf(b));
  const firstRow = rows[0];
  const rowCount = indexOf(rows[rows.length - 1]) + 1;
  const totalHeight = parseFloat(list.style.height);
  // 위치를 읽을 수 없으면(null) 자리를 차지하는지 알 수 없으므로 읽지 못한 줄로 봄
  const isCollapsed = (row, i) => {
    const top = getCellOffsetY(row);
    const bottom = i + 1 < rows.length ? getCellOffsetY(rows[i + 1]) : totalHeight;
    return row.childElementCount === 0 && top !== null && bottom !== null && Math.abs(bottom - top) < 2;
  };
  const isRead = (row, i) => isCollapsed(row, i) || findUserCells(row).some(getHandleFromUserCell);
  const rowInfo = { read: rows.filter(isRead).map(indexOf), last: rowCount - 1 };
  while (rows.length > 1 && rows[rows.length - 1].childElementCount === 0) rows.pop();
  const lastRow = rows[rows.length - 1];
  const atTop = indexOf(firstRow) === 0 && getCellOffsetY(firstRow) === 0;

  const bounds = getVisibleBounds(lastRow);
  const lastRect = lastRow.getBoundingClientRect();
  const lastY = getCellOffsetY(lastRow);
  const reachedTotalHeight = lastY !== null && totalHeight > 0 && lastY + lastRect.height >= totalHeight - 2;
  const lastRowVisible = lastRect.height > 0 && lastRect.bottom <= bounds.bottom + 1 && lastRect.bottom > bounds.top;
  const endsWithMember = findUserCells(lastRow).length > 0;

  let nothingAfter = true;
  for (let el = list.nextElementSibling; el; el = el.nextElementSibling) {
    if (el.getBoundingClientRect().height > 0 || el.textContent.trim() || el.matches('[role="status"], [role="progressbar"]')) nothingAfter = false;
  }
  const atEnd = reachedTotalHeight && lastRowVisible && endsWithMember && nothingAfter;
  return { atTop, atEnd, fullPages: atEnd && rowCount % AG_NEW_LIST_PAGE_SIZE === 0, rows: rowInfo };
}

// 멤버 화면을 맨 위부터 이어서 봤는지 기록 (progress: 처음에는 빈 객체 {}, 이 함수가 fromTop · last 를 채움).
// X 는 화면 근처의 멤버만 그리므로, 방금 본 구간과 이번 구간에 겹치는 멤버가 있어야 그 사이에 건너뛴 멤버가 없다고 볼 수 있음.
// 겹치지 않으면(빠르게 건너뜀) 맨 위부터 다시 이어서 봐야 함.
// rows: 새 화면은 줄마다 번호(data-index)가 있으므로, 0번부터 지금 구간까지 읽지 못한 번호가 하나도 없는지도 확인 (readNewMemberListWindow)
// 반환: 맨 위부터 지금 구간까지 빠짐없이 봤으면 true
function trackMemberListProgress(progress, visibleMembers, atTop, rows) {
  const current = (Array.isArray(visibleMembers) ? visibleMembers : []).map(m => String(m).toLowerCase());
  const overlaps = Array.isArray(progress.last) && current.some(m => progress.last.indexOf(m) !== -1);
  if (atTop) {
    // 맨 위에서 새로 시작 (예전에 읽은 줄 번호는 목록이 바뀌어 맞지 않을 수 있으므로 버림)
    if (progress.fromTop !== true) progress.readRows = new Set();
    progress.fromTop = true;
  } else if (!overlaps) {
    progress.fromTop = false;
  }
  progress.last = current;
  if (!rows) return progress.fromTop === true;

  if (!progress.readRows) progress.readRows = new Set();
  rows.read.forEach(index => progress.readRows.add(index));
  for (let index = 0; index <= rows.last; index++) {
    if (!progress.readRows.has(index)) return false;
  }
  return progress.fromTop === true;
}

// ==========================================
// [끝까지 스캔]: 멤버 목록을 자동으로 스크롤하며 끝까지 읽기 (언제 스크롤할지는 content.js, 판단은 여기)
// ==========================================

// 자동 스캔 기본값
// - settleMs: 목록 끝에 닿은 상태가 이 시간 동안 그대로여야 끝난 것으로 봄 (X 가 다음 쪽을 불러오기 직전일 수 있음)
// - stuckMs: 스크롤해도 새 멤버·목록 높이·스크롤 위치가 이 시간 동안 그대로면 멈춤 (불러오기 실패 등)
// - maxRestarts: 맨 위부터 이어서 읽지 못했을 때 처음부터 다시 읽는 최대 횟수
var AG_AUTO_SCAN_DEFAULTS = { settleMs: 2500, stuckMs: 15000, maxRestarts: 3 };

// 멤버 목록을 스크롤하는 상자: 첫 멤버 줄에서 위로 올라가며 세로로 넘쳐서 스크롤되는 부모를 찾음 (멤버 창).
// 없으면 페이지 자체(document.scrollingElement). 멤버 줄이 없으면 null
function findMemberListScroller(container, dialog) {
  const cell = findUserCells(container).find(candidate => !isExcludedUserCell(candidate, dialog || null));
  if (!cell) return null;
  const doc = cell.ownerDocument;
  const view = doc.defaultView;
  for (let parent = cell.parentElement; parent; parent = parent.parentElement) {
    if (parent === doc.documentElement || parent === doc.body) break;
    const overflowY = view.getComputedStyle(parent).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && parent.scrollHeight > parent.clientHeight + 1) {
      return parent;
    }
  }
  return doc.scrollingElement || doc.documentElement;
}

// 한 번에 스크롤할 거리: 보이는 높이의 60%. 앞 구간과 겹쳐야 그 사이 멤버를 건너뛰지 않았다고 볼 수 있음 (trackMemberListProgress)
function getAutoScanStep(viewHeight) {
  const height = Number(viewHeight) > 0 ? Number(viewHeight) : 0;
  return Math.max(120, Math.round(height * 0.6));
}

// 자동 스캔의 다음 할 일. scan: 스캔마다 처음에는 빈 객체 {} (이 함수가 기록을 채움)
// view: { atEnd, fromTop, seenCount, scrollTop, scrollHeight, clientHeight } — 지금 화면을 읽은 결과
//   atEnd: 그려진 구간이 목록 끝인지 (readMemberListWindow), fromTop: 맨 위부터 빠짐없이 이어서 봤는지 (trackMemberListProgress)
// 반환:
//   'scroll'     아래로 한 번 더 스크롤
//   'wait'       그대로 기다림 (불러오는 중, 또는 끝에 닿은 상태가 settleMs 동안 유지되는지 보는 중)
//   'restart'    맨 위로 돌아가 다시 읽기 (중간을 건너뛰어 이어서 읽지 못함)
//   'done'       맨 위부터 끝까지 다 읽음
//   'stuck'      stuckMs 동안 아무 변화가 없음 (불러오기 실패 등)
//   'incomplete' 다시 읽기를 maxRestarts 번 해도 맨 위부터 이어서 읽지 못함
function nextAutoScanStep(scan, view, now, options) {
  const opts = Object.assign({}, AG_AUTO_SCAN_DEFAULTS, options || {});
  // 기록이 없으면 지금부터 (now 가 0 일 수도 있으므로 숫자인지로 확인)
  if (typeof scan.idleSince !== 'number') scan.idleSince = now;
  if (typeof scan.restarts !== 'number') scan.restarts = 0;

  // 화면에 변화가 있으면(새 멤버, 목록 높이, 스크롤 위치) "멈춤" 판단을 처음부터
  const seenCount = Number(view.seenCount) || 0;
  const scrollTop = Number(view.scrollTop) || 0;
  const scrollHeight = Number(view.scrollHeight) || 0;
  if (seenCount !== scan.lastCount || scrollHeight !== scan.lastHeight || scrollTop !== scan.lastTop) {
    scan.lastCount = seenCount;
    scan.lastHeight = scrollHeight;
    scan.lastTop = scrollTop;
    scan.idleSince = now;
  }

  if (!view.fromTop) {
    scan.endSince = null;
    if (scan.restarts >= opts.maxRestarts) return 'incomplete';
    scan.restarts += 1;
    scan.idleSince = now;
    return 'restart';
  }

  if (view.atEnd) {
    // 끝에 닿은 상태가 settleMs 동안 그대로일 때만 끝 (그 사이 멤버가 더 보이면 처음부터 다시 기다림)
    if (typeof scan.endSince !== 'number' || scan.endCount !== seenCount) {
      scan.endSince = now;
      scan.endCount = seenCount;
      return 'wait';
    }
    return now - scan.endSince >= opts.settleMs ? 'done' : 'wait';
  }
  scan.endSince = null;

  if (now - scan.idleSince >= opts.stuckMs) return 'stuck';
  const canScroll = scrollTop + (Number(view.clientHeight) || 0) < scrollHeight - 1;
  return canScroll ? 'scroll' : 'wait';
}

// 컨테이너 안 사용자 칸들에서 멤버 핸들 목록 추출 (추천 계정 등은 제외, 중복 제거)
function extractMembersFromContainer(container, dialog) {
  const members = new Set();
  findUserCells(container).forEach((cell) => {
    if (isExcludedUserCell(cell, dialog || null)) return;
    const handle = getHandleFromUserCell(cell);
    if (handle) members.add(handle);
  });
  return Array.from(members);
}

// 같은 리스트·멤버 조합을 다시 보내지 않기 위한 서명 (순서·대소문자 무관)
function buildScrapeSignature(listName, members) {
  const sorted = (members || []).map(m => String(m).toLowerCase()).sort();
  return listName + '|' + sorted.join(',');
}
