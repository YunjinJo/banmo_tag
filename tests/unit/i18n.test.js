// tests/unit/i18n.test.js — extension/shared/i18n.js 단위 테스트
// tests/test-runner.html 이 불러옵니다 (describe · it · assert… 도 거기에 있음). 실행 방법은 tests/unit/README.md

describe('화면 언어 사전 (AG_MESSAGES)', () => {
  // 문구 속 {이름} 목록 (겹치는 이름은 하나로. {count|one|other} 는 count)
  const placeholders = text => [...new Set([...String(text).matchAll(/\{(\w+)(?:\|[^}]*)?\}/g)].map(m => m[1]))].sort();

  it('모든 언어가 같은 키를 가짐 (한 언어에만 넣고 빠뜨린 문구가 없음)', () => {
    const base = Object.keys(AG_MESSAGES[AG_DEFAULT_LANGUAGE]).sort();
    assert(base.length > 100, '사전이 비어 있지 않아야 함');
    AG_LANGUAGES.forEach((lang) => {
      const keys = Object.keys(AG_MESSAGES[lang] || {}).sort();
      const lacking = base.filter(k => keys.indexOf(k) === -1);
      const extra = keys.filter(k => base.indexOf(k) === -1);
      assertDeepEqual(lacking, [], `${lang} 에 없는 키`);
      assertDeepEqual(extra, [], `${lang} 에만 있는 키`);
    });
  });

  it('같은 키의 문구는 언어마다 같은 {이름}을 씀 (번역하다 {count} 를 빠뜨리거나 이름을 바꾸지 않음)', () => {
    const base = AG_MESSAGES[AG_DEFAULT_LANGUAGE];
    AG_LANGUAGES.forEach((lang) => {
      Object.keys(base).forEach((key) => {
        assertDeepEqual(placeholders(AG_MESSAGES[lang][key]), placeholders(base[key]), `${lang} '${key}'`);
      });
    });
  });

  it('문구는 모두 글자이고, 비어 있는 것은 정해 둔 단위뿐', () => {
    AG_LANGUAGES.forEach((lang) => {
      Object.keys(AG_MESSAGES[lang]).forEach((key) => {
        const text = AG_MESSAGES[lang][key];
        assertEqual(typeof text, 'string', `${lang} '${key}'`);
        // 영어는 "보일 배지 수 [3] 개" 의 단위를 쓰지 않음
        if (text === '') assertDeepEqual([lang, key], ['en', 'display.maxBadges.unit']);
      });
    });
  });

  it('**굵게** 표시는 짝이 맞음 (도움말)', () => {
    AG_LANGUAGES.forEach((lang) => {
      Object.keys(AG_MESSAGES[lang]).forEach((key) => {
        const marks = AG_MESSAGES[lang][key].split('**').length - 1;
        assertEqual(marks % 2, 0, `${lang} '${key}'`);
      });
    });
  });

  it('언어 선택 이름이 모든 언어에 있음', () => {
    AG_LANGUAGES.forEach(lang => assert(typeof AG_LANGUAGE_NAMES[lang] === 'string' && AG_LANGUAGE_NAMES[lang], lang));
  });
});

describe('번역 (normalizeLanguage, formatMessage, translate)', () => {
  it('normalizeLanguage: 지원하는 언어만, 그 밖에는 한국어', () => {
    assertEqual(normalizeLanguage('en'), 'en');
    assertEqual(normalizeLanguage('ko'), 'ko');
    assertEqual(normalizeLanguage('fr'), 'ko');
    assertEqual(normalizeLanguage('EN'), 'ko', '대소문자까지 같아야 함');
    assertEqual(normalizeLanguage(undefined), 'ko');
  });

  it('formatMessage: {이름}을 채우고, {count|one|other} 는 1 이면 one', () => {
    assertEqual(formatMessage("'{name}' {count}명", { name: '친구', count: 3 }), "'친구' 3명");
    assertEqual(formatMessage('{count} {count|member|members}', { count: 1 }), '1 member');
    assertEqual(formatMessage('{count} {count|member|members}', { count: 0 }), '0 members');
    assertEqual(formatMessage('{count} {count|member|members}', { count: '1' }), '1 member', '글자 "1" 도 1');
    assertEqual(formatMessage('{name} / {missing}', { name: 'a' }), 'a / {missing}', '없는 이름은 그대로');
    assertEqual(formatMessage('{name}', { name: '{count}', count: 9 }), '{count}', '채운 값 안의 {…} 는 다시 바꾸지 않음');
    assertEqual(formatMessage('{name}', null), '{name}');
  });

  it('translate: 고른 언어 → 없으면 한국어 → 사전에 없는 글자는 그대로', () => {
    assertEqual(translate('ko', 'err.notXTab'), '현재 탭이 X(Twitter) 페이지가 아닙니다.');
    assertEqual(translate('en', 'err.notXTab'), 'The current tab is not an X (Twitter) page.');
    assertEqual(translate('fr', 'err.notXTab'), '현재 탭이 X(Twitter) 페이지가 아닙니다.', '모르는 언어는 한국어');
    assertEqual(translate('en', 'sheet.showMembers', { count: 1 }), 'Show 1 member');
    assertEqual(translate('en', 'sheet.showMembers', { count: 2 }), 'Show 2 members');
    assertEqual(translate('ko', 'sheet.showMembers', { count: 2 }), '멤버 2명 보기');
    assertEqual(translate('en', 'QUOTA_BYTES quota exceeded'), 'QUOTA_BYTES quota exceeded', '오류 원문은 그대로');
    assertEqual(translate('en', '예전 버전이 저장한 안내 {x}', { x: 1 }), '예전 버전이 저장한 안내 {x}', '사전에 없는 글자는 채우지도 않음');
    assertEqual(translate('en', undefined), '');
    assertEqual(translate('en', null), '');
  });

  it('translate: 결과 객체를 그대로 params 로 넘길 수 있음 (renameList 의 err.nameTaken)', () => {
    const outcome = { success: false, message: 'err.nameTaken', name: '동료' };
    assertEqual(translate('ko', outcome.message, outcome), "'동료' 리스트가 이미 있습니다. 다른 이름을 입력해주세요.");
    assertEqual(translate('en', outcome.message, outcome), "A list named '동료' already exists. Please enter a different name.");
  });
});

describe('팝업 화면에 문구 채우기 (setRichText, setTranslatedText, applyTranslations)', () => {
  it('setRichText: **굵게** 는 <strong>, 나머지는 글자 (HTML 로 해석하지 않음)', () => {
    const el = document.createElement('li');
    setRichText(el, '**[가져오기]**: <b>바로</b> **멤버**');
    assertEqual(el.querySelectorAll('strong').length, 2);
    assertEqual(el.querySelector('strong').textContent, '[가져오기]');
    assertEqual(el.querySelector('b'), null, '<b> 는 글자 그대로');
    assertEqual(el.textContent, '[가져오기]: <b>바로</b> 멤버');
    setRichText(el, '굵게 없음');
    assertEqual(el.childNodes.length, 1);
    assertEqual(el.textContent, '굵게 없음');
  });

  it('applyTranslations: data-i18n · data-i18n-rich · title · aria-label · placeholder 를 고른 언어로', () => {
    const root = document.createElement('div');
    root.innerHTML = '<button data-i18n="sync.autoScan" data-i18n-title="sync.autoScan.title"></button>' +
      '<li data-i18n-rich="help.collect.2"></li>' +
      '<input data-i18n-placeholder="manual.namePlaceholder" data-i18n-aria-label="common.listName">' +
      '<span data-i18n="no.suchKey"></span>';
    applyTranslations(root, 'en');
    const button = root.querySelector('button');
    assertEqual(button.textContent, 'Scan to end');
    assertEqual(button.title, AG_MESSAGES.en['sync.autoScan.title']);
    assertEqual(root.querySelector('li strong').textContent, '[Import from current tab]');
    assertEqual(root.querySelector('input').placeholder, 'e.g. Key people');
    assertEqual(root.querySelector('input').getAttribute('aria-label'), 'List name');
    assertEqual(root.querySelector('span').textContent, 'no.suchKey', '없는 키는 키 그대로 (validate.js 가 미리 막음)');

    applyTranslations(root, 'ko');
    assertEqual(button.textContent, '끝까지 스캔');
    assertEqual(root.querySelector('li strong').textContent, '[현재 탭에서 가져오기]');
  });

  it('setTranslatedText: 바꾼 키(와 값)를 적어 두어 언어를 바꿔도 그 키로 다시 채움', () => {
    const root = document.createElement('div');
    root.innerHTML = '<button data-i18n="sync.autoScan"></button><span></span>';
    const button = root.querySelector('button');
    setTranslatedText(button, 'ko', 'sync.stopScan');
    assertEqual(button.textContent, '스캔 중지');
    const span = root.querySelector('span');
    setTranslatedText(span, 'ko', 'sheet.count', { count: 1 });
    assertEqual(span.textContent, '1명');

    applyTranslations(root, 'en');
    assertEqual(button.textContent, 'Stop scan', '[끝까지 스캔]으로 되돌아가지 않음');
    assertEqual(span.textContent, '1 member');

    setTranslatedText(span, 'en', 'sheet.rename');
    assertEqual(span.dataset.i18nParams, undefined, '값이 없으면 이전 값을 지움');
    assertEqual(span.textContent, 'Rename');
  });
});
