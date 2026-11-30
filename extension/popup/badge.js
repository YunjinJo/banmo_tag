// popup/badge.js — 배지 기본 스타일 (모든 리스트 공통) · 글자 크기/폰트 선택 목록
// 팝업 코드는 화면 단위 파일로 나뉘어 있고 최상위 함수·변수를 서로 공유합니다 (파일 목록과 읽는 순서는 popup.js 머리말).

// 고를 수 있는 배지 글자 크기(px)
const FONT_SIZES = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

function fillSizeOptions(select, selected) {
  FONT_SIZES.forEach((size) => {
    const opt = makeElement('option', null, `${size}px`);
    opt.value = String(size);
    opt.selected = size === selected;
    select.appendChild(opt);
  });
}

// 폰트 이름 중 'font.system'(시스템 기본)은 문구 키라 지금 언어로, 나머지는 폰트 이름 그대로 (t 가 그대로 돌려줌)
function fillFontOptions(select, selected) {
  AG_FONT_FAMILIES.forEach((font) => {
    const opt = makeElement('option', null, t(AG_FONT_LABELS[font] || font));
    opt.value = font;
    opt.selected = font === selected;
    select.appendChild(opt);
  });
}

// 언어를 바꾸면 [기본 스타일] 탭의 폰트 목록을 새 이름으로 (시트의 목록은 시트를 다시 그릴 때 새로 만듦)
function refillFontOptions() {
  const select = byId('badge-font-family');
  if (!select) return;
  select.textContent = '';
  fillFontOptions(select, badgeSettings.fontFamily);
}

// 공통 설정 영역의 "개별 스타일 N개" 안내
function updateCustomStyleCount() {
  const label = byId('badge-custom-count');
  if (!label) return;
  const count = countListsWithStyle(renderedLists);
  label.textContent = count > 0 ? t('badge.customCount', { count }) : t('badge.allCommon');
}

// 공통 설정 [모든 리스트에 적용]: 리스트별 글자 스타일을 모두 지워 공통 스타일을 쓰게 함
async function applyCommonStyleToAll() {
  const result = await chrome.storage.local.get(['lists']);
  const count = countListsWithStyle(result.lists || {});
  if (count === 0) {
    showSyncStatus(() => t('badge.alreadyCommon'), false);
    return;
  }
  if (!await askConfirm(() => t('badge.applyAllConfirm', { count }), 'badge.applyAllOk')) return;
  const ok = await updateLists((l) => {
    clearAllListStyles(l);
  });
  if (ok) showSyncStatus(() => t('badge.appliedAll', { count }), false);
}

async function loadBadgeSettings() {
  const result = await chrome.storage.local.get(['badgeSettings']);
  badgeSettings = { ...AG_DEFAULT_BADGE_SETTINGS, ...(result.badgeSettings || {}) };
  applyBadgeSettingsUI();
}

// 컬러 피커는 드래그하는 동안 input 이벤트가 계속 일어나므로 묶어서 저장
const saveBadgeSettings = debounce(() => {
  chrome.storage.local.set({ badgeSettings }).catch((err) => {
    showSyncStatus(() => t('badge.saveFailed'), true);
    console.error(err);
  });
}, 150);

// 현재 설정값을 입력란과 미리보기에 반영
function applyBadgeSettingsUI() {
  const colorInput = byId('badge-text-color');
  const sizeInput = byId('badge-font-size');
  const fontInput = byId('badge-font-family');
  if (colorInput) colorInput.value = badgeSettings.textColor;
  if (sizeInput) sizeInput.value = String(badgeSettings.fontSize);
  if (fontInput) fontInput.value = badgeSettings.fontFamily;
  updateBadgePreview();
}

// 미리보기도 타임라인과 같은 함수로 스타일 적용
function updateBadgePreview() {
  const preview = byId('badge-preview');
  if (preview) applyBadgeStyle(preview, AG_DEFAULT_LIST_COLOR, badgeSettings, true);
}

// 설정 하나를 바꾸고 미리보기·저장
function updateBadgeSetting(key, value) {
  badgeSettings[key] = value;
  updateBadgePreview();
  saveBadgeSettings();
}

function setupBadgeSettings() {
  const sizeSelect = byId('badge-font-size');
  const fontSelect = byId('badge-font-family');
  if (sizeSelect) fillSizeOptions(sizeSelect, badgeSettings.fontSize);
  if (fontSelect) fillFontOptions(fontSelect, badgeSettings.fontFamily);

  byId('badge-text-color')?.addEventListener('input', e => updateBadgeSetting('textColor', e.target.value));
  sizeSelect?.addEventListener('change', e => updateBadgeSetting('fontSize', parseInt(e.target.value, 10)));
  fontSelect?.addEventListener('change', e => updateBadgeSetting('fontFamily', e.target.value));

  byId('badge-reset-btn')?.addEventListener('click', () => {
    badgeSettings = { ...AG_DEFAULT_BADGE_SETTINGS };
    applyBadgeSettingsUI();
    saveBadgeSettings();
  });

  byId('badge-apply-all-btn')?.addEventListener('click', applyCommonStyleToAll);
}
