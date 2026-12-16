// shared/health.js — X 화면 구조 진단 (X 가 화면 구조를 바꿨는지)
// content.js 가 진단 결과를 저장하고(structureHealth), 팝업이 경고로 보여 줍니다.
// ⚠️ shared/ 파일의 최상위에는 function 선언과 var 만 씁니다 (이유는 shared/base.js 머리말).

// 화면 구조 진단 영역별 팝업 표시 이름 (문구 키, shared/i18n.js)
var AG_HEALTH_AREA_LABELS = { members: 'health.area.members', timeline: 'health.area.timeline' };

// 화면 구조 진단에서 "사용자 링크"로 세지 않는 경로 (메뉴 링크가 많아 위 목록보다 넓음)
var AG_NAV_PATHS = ['home', 'explore', 'notifications', 'messages', 'lists', 'bookmarks', 'settings', 'i',
  'search', 'compose', 'jobs', 'premium', 'communities', 'tos', 'privacy'];

// 알림 화면의 알림 한 개 (예전 화면, 새 화면)
var AG_NOTIFICATION_SELECTOR = 'article[data-testid="notification"], [role="link"][data-navigation-stop] > article';

// 컨테이너 안의 사용자 프로필 링크(/handle) 수 (중복·메뉴 링크 제외). 새 화면은 사용자 줄이 <a> 가 아니라 data-href 를 가진 상자
function countProfileLinks(container) {
  if (!container || !container.querySelectorAll) return 0;
  const handles = new Set();
  container.querySelectorAll('a[href^="/"], [data-href^="/"]').forEach((el) => {
    const handle = getHandleFromProfileHref(el.getAttribute('href') || el.getAttribute('data-href'));
    if (handle && AG_NAV_PATHS.indexOf(handle.toLowerCase()) === -1) handles.add(handle.toLowerCase());
  });
  return handles.size;
}

// 확장 프로그램이 기대하는 화면 구조가 보이는지 진단.
// - { area: 'members'|'timeline', ok: true }   정상
// - { area, ok: false, message }                사용자 정보는 보이는데 기대한 구조가 없음 → X 구조 변경 의심 (message 는 문구 키)
// - null                                        판단할 수 없음 (로딩 중, 트윗이 거의 없는 화면 등)
function diagnoseStructure(doc, urlInfo, dialog) {
  if (!doc || !doc.querySelectorAll) return null;
  if (urlInfo && (urlInfo.isMembers || dialog)) return diagnoseMembersView(doc, urlInfo, dialog);
  return diagnoseTimeline(doc);
}

function diagnoseMembersView(doc, urlInfo, dialog) {
  const suspect = message => ({ area: 'members', ok: false, message });
  let container = dialog || getPageColumn(doc);
  if (!container) {
    return countProfileLinks(doc) >= 3 ? suspect('health.noPrimaryColumn') : null;
  }
  if (findUserCells(container).length > 0) return { area: 'members', ok: true };
  // 리스트 화면 위에 멤버 창이 뜨는 중: 본문(리스트 트윗)에 멤버가 없는 것은 정상이므로, 알아보지 못한 창이 있을 때만 그 창을 봄
  if (!dialog && isListPageColumn(container, urlInfo)) container = doc.querySelector('[role="dialog"]');
  return countProfileLinks(container) >= 3 ? suspect('health.noUserCell') : null;
}

function diagnoseTimeline(doc) {
  const suspect = message => ({ area: 'timeline', ok: false, message });
  const tweets = doc.querySelectorAll(AG_TWEET_SELECTOR);
  if (tweets.length === 0) {
    // 알림 화면의 알림, 뉴스 화면의 기사 카드(사용자 링크가 없음)도 article 이지만 트윗이 아님
    const others = Array.from(doc.querySelectorAll('article')).filter(a => !a.matches(AG_NOTIFICATION_SELECTOR) && countProfileLinks(a) > 0);
    return others.length >= 3 ? suspect('health.noTweet') : null;
  }
  const hasAuthorName = Array.from(tweets).some(t => getTweetAuthors(t).length > 0);
  if (hasAuthorName) return { area: 'timeline', ok: true };
  return tweets.length >= 3 ? suspect('health.noUserName') : null;
}

// 팝업에 보여줄 구조 경고 (최근 maxAgeDays 일 안에 기록된 ok:false 항목). label · message 는 문구 키
// (예전 버전이 저장한 한국어 안내는 그대로: translate 가 사전에 없는 글자는 그대로 돌려줌)
function getStructureWarnings(health, nowMs, maxAgeDays) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const maxAgeMs = (maxAgeDays || 14) * 24 * 60 * 60 * 1000;
  const warnings = [];
  ['members', 'timeline'].forEach((area) => {
    const h = health && health[area];
    if (!h || h.ok !== false || typeof h.at !== 'number') return;
    if (now - h.at > maxAgeMs) return;
    warnings.push({ area, label: AG_HEALTH_AREA_LABELS[area], message: h.message || '', at: h.at });
  });
  return warnings;
}
