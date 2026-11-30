// popup/ui-settings.js — 화면 설정 (테마 · 리스트 정렬 · 언어)
// 팝업 코드는 화면 단위 파일로 나뉘어 있고 최상위 함수·변수를 서로 공유합니다 (파일 목록과 읽는 순서는 popup.js 머리말).

// 마지막으로 화면에 적용한 언어 (바뀌었을 때만 화면 전체를 다시 그림)
let appliedLanguage = null;

// 테마 적용: 'system' 이면 data-theme 을 지워 CSS 의 prefers-color-scheme 을 따름
function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  try {
    localStorage.setItem(THEME_CACHE_KEY, theme); // 다음에 팝업을 열 때 깜빡임 없이 바로 적용
  } catch {
    // 저장소를 쓸 수 없으면 다음에 잠깐 시스템 테마로 보였다가 바뀜
  }
}

// 지난번에 고른 언어 (저장소를 읽기 전 첫 화면용). 없거나 읽을 수 없으면 기본 언어
function readCachedLanguage() {
  try {
    return normalizeLanguage(localStorage.getItem(LANGUAGE_CACHE_KEY));
  } catch {
    return AG_DEFAULT_LANGUAGE;
  }
}

// 화면 글자를 지금 언어로: HTML 의 data-i18n* 요소, 문서 언어·제목, 언어 선택.
// 첫 적용이 아니면 코드가 그리는 부분(리스트 표 · 시트 · [설정] 미리보기 · 폰트 목록 · 구조 경고)과 떠 있는 안내 · 확인 상자도 다시 씀.
// 그렇게 화면을 다시 그렸으면 true (popup.js 가 같은 내용을 한 번 더 그리지 않도록)
function applyLanguage() {
  const lang = uiSettings.language;
  if (lang === appliedLanguage) return false;
  const firstApply = appliedLanguage === null;
  appliedLanguage = lang;

  document.documentElement.lang = lang;
  document.title = t('app.title');
  applyTranslations(document, lang);
  const radio = byId('language-' + lang);
  if (radio) radio.checked = true;
  try {
    localStorage.setItem(LANGUAGE_CACHE_KEY, lang);
  } catch {
    // 저장소를 쓸 수 없으면 다음에 잠깐 기본 언어로 보였다가 바뀜
  }
  if (firstApply) return false;

  refillFontOptions();
  if (listsRendered) renderLists(renderedLists);
  renderHealthWarning(lastStructureHealth);
  retranslateOpenMessages();
  return true;
}

async function loadUiSettings() {
  const result = await chrome.storage.local.get(['uiSettings']);
  uiSettings = normalizeUiSettings(result.uiSettings);
  applyUiSettingsUI();
}

// 테마 · 정렬 선택 · 언어를 화면에 반영. 언어가 바뀌어 화면을 다시 그렸으면 true (applyLanguage)
function applyUiSettingsUI() {
  applyTheme(uiSettings.theme);
  const radio = byId('theme-' + uiSettings.theme);
  if (radio) radio.checked = true;
  const sort = byId('list-sort');
  if (sort) sort.value = uiSettings.listSort;
  return applyLanguage();
}

function saveUiSetting(key, value) {
  uiSettings = normalizeUiSettings({ ...uiSettings, [key]: value });
  applyUiSettingsUI();
  if (key === 'listSort') renderLists(renderedLists);
  chrome.storage.local.set({ uiSettings }).catch((err) => {
    showSyncStatus(() => t('ui.saveFailed'), true);
    console.error(err);
  });
}

function setupUiSettings() {
  [['theme', 'theme'], ['language', 'language']].forEach(([name, key]) => {
    document.querySelectorAll(`input[name="${name}"]`).forEach((input) => {
      input.addEventListener('change', () => {
        if (input.checked) saveUiSetting(key, input.value);
      });
    });
  });
  byId('list-sort')?.addEventListener('change', e => saveUiSetting('listSort', e.target.value));
}
