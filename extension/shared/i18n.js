// shared/i18n.js — 화면 언어 (한국어 · English): 문구 사전과 번역 도우미
// 팝업은 이 사전으로 화면 글자를 바꾸고, content.js 는 타임라인 배지의 안내(+N 툴팁)에 씁니다.
// ⚠️ shared/ 파일의 최상위에는 function 선언과 var 만 씁니다 (이유는 shared/base.js 머리말).
//
// - 언어는 chrome.storage.local 의 uiSettings.language ('ko' | 'en', 기본 'ko'. shared/ui.js normalizeUiSettings)
// - 문구는 "키"로 주고받습니다. content.js · background.js · shared/ 의 검사 함수는 안내 문구 대신 키(예: 'err.notXTab')를
//   돌려주고, 화면에 보여 주는 곳(팝업)이 사용자가 고른 언어로 바꿉니다 (translate). 사전에 없는 글자는 그대로 보여 줌
//   (오류 메시지 원문 등)
// - 문구 안의 {name} 은 params.name 으로 바뀝니다. {count|one|other} 는 count 가 1 이면 one, 아니면 other (영어 단수·복수)
// - 팝업 HTML 은 data-i18n(글자) · data-i18n-rich(**굵게** 를 쓰는 글자) · data-i18n-title · data-i18n-aria-label ·
//   data-i18n-placeholder 에 키를 적고 applyTranslations 가 채웁니다 (innerHTML 은 쓰지 않음)
// - 키를 새로 쓰면 모든 언어에 같이 넣습니다. 언어마다 키·{이름}이 같은지는 tests/unit/i18n.test.js,
//   코드와 popup.html 이 쓰는 키가 사전에 있는지는 scripts/validate.js 가 확인합니다

var AG_LANGUAGES = ['ko', 'en'];
var AG_DEFAULT_LANGUAGE = 'ko';
// 언어 선택에 보이는 이름 (각 언어로 적음. 번역하지 않음)
var AG_LANGUAGE_NAMES = { ko: '한국어', en: 'English' };
// 팝업 HTML 의 번역용 속성 → 채울 속성
var AG_I18N_ATTRIBUTES = { 'data-i18n-title': 'title', 'data-i18n-aria-label': 'aria-label', 'data-i18n-placeholder': 'placeholder' };

var AG_MESSAGES = {
  ko: {
    // 공통
    'app.title': 'banmo tag 설정',
    'common.close': '닫기',
    'common.save': '저장',
    'common.cancel': '취소',
    'common.ok': '확인',
    'common.preview': '미리보기',
    'common.listName': '리스트 이름',
    'common.badgeColor': '배지 색',
    'common.timelineDisplay': '타임라인 표시',

    // 머리글 · ⋯ 메뉴 · 안내
    'header.settings': '설정',
    'header.settings.title': '설정 (언어 · 배지 순서 · 표시 방식)',
    'header.openTab': '새 탭에서 열기',
    'header.menu': '메뉴',
    'menu.export': '백업 파일로 내보내기',
    'menu.import': '백업 파일 가져오기',
    'menu.reset': '모든 리스트 초기화',
    'perm.title': 'x.com 접근 권한이 꺼져 있습니다',
    'perm.body': '이 브라우저에서 banmo tag 의 x.com 접근이 허용되지 않아 멤버 수집과 배지가 동작하지 않습니다.',
    'perm.grant': 'x.com 접근 허용',
    'perm.granted': 'x.com 접근을 허용했습니다. 열려 있는 X 탭을 새로고침(F5)해주세요.',
    'perm.denied': 'x.com 접근이 허용되지 않았습니다.',
    'firefox.note': '파이어폭스에서는 팝업에서 파일·색상 선택 창을 열면 팝업이 닫혀 버려서, 백업과 "다른 색" 선택은 새 탭에서 열립니다.',
    'status.close': '안내 닫기',

    // 탭
    'tabs.label': '화면',
    'tabs.lists': '리스트',
    'tabs.style': '기본 스타일',
    'tabs.help': '도움말',

    // [현재 탭에서 가져오기] · [끝까지 스캔] · [뺀 멤버 정리]
    'sync.importNow': '현재 탭에서 가져오기',
    'sync.importNow.title': '지금 보고 있는 X 리스트 멤버 화면에서 멤버를 가져옵니다.',
    'sync.autoScan': '끝까지 스캔',
    'sync.autoScan.title': 'X 멤버 화면을 맨 위부터 끝까지 자동으로 스크롤하며 멤버를 모두 읽고, 끝나면 뺀 멤버 정리 미리보기를 보여 줍니다.',
    'sync.stopScan': '스캔 중지',
    'sync.cleanup': '뺀 멤버 정리',
    'sync.cleanup.title': '이번에 멤버 화면에서 확인한 멤버로 저장 목록을 교체합니다. X 리스트에서 뺀 멤버가 자동으로 지워지지 않았을 때 씁니다.',
    'sync.collecting': '데이터 수집 중...',
    'sync.added': '새로 {count}명 추가',
    'sync.noNew': '새 멤버 없음',
    'sync.result': "'{name}' 총 {count}명 ({detail})",
    'sync.noMembersFound': '리스트 멤버를 찾을 수 없습니다. 멤버 화면을 열어주세요.',
    'scan.starting': '멤버 화면을 맨 위부터 스캔합니다...',
    'scan.startFailed': '스캔을 시작하지 못했습니다.',
    'scan.progress': "'{name}' 멤버 화면을 스크롤하며 확인 중... {count}명",
    'scan.stopped': '스캔이 멈췄습니다.',
    'scan.stoppedRetry': '스캔이 멈췄습니다. 멤버 화면에서 다시 시도해주세요.',
    'scan.userStopped': 'X 화면을 직접 스크롤하거나 눌러서 스캔을 멈췄습니다. 지금까지 본 멤버는 그대로 남아 있습니다.',
    'scan.stoppedKept': '스캔을 멈췄습니다. 지금까지 본 멤버는 그대로 남아 있습니다.',
    'scan.membersOnly': '끝까지 스캔은 리스트의 "멤버" 화면에서만 할 수 있습니다.',
    'scan.navigated': '다른 화면으로 이동해서 스캔을 멈췄습니다.',
    'scan.tooLong': '스캔 시간이 너무 길어 멈췄습니다. 지금까지 본 멤버는 그대로 남아 있습니다.',
    'scan.listLost': '멤버 목록을 찾을 수 없어 스캔을 멈췄습니다.',
    'scan.stuck': '목록이 더 불러와지지 않아 스캔을 멈췄습니다. 잠시 뒤 다시 시도해주세요.',
    'scan.broken': '목록을 맨 위부터 이어서 읽지 못했습니다. 직접 끝까지 스크롤한 뒤 [뺀 멤버 정리]를 눌러주세요.',
    'replace.prepareFailed': '뺀 멤버 정리를 준비하지 못했습니다.',
    'replace.upToDate': "'{name}' 멤버 목록이 이미 최신입니다. ({count}명)",
    'replace.upToDateAfterScan': "끝까지 스캔했습니다. '{name}' 멤버 목록이 이미 최신입니다. ({count}명)",
    'replace.confirmOk': '교체',
    'replace.failed': '뺀 멤버 정리에 실패했습니다.',
    'replace.done': "'{name}' 멤버를 교체했습니다. 총 {count}명 (추가 {added}명, 삭제 {removed}명)",
    'replace.more': ' 외 {count}명',
    'replace.warnHalf': '⚠️ 저장된 {count}명 중 절반 이상이 삭제됩니다. 멤버 화면을 끝까지 스크롤했는지 꼭 확인하세요.',
    'replace.warnHalfAfterScan': '⚠️ 저장된 {count}명 중 절반 이상이 삭제됩니다. X 리스트의 멤버 수와 맞는지 확인하세요.',
    'replace.scannedAll': '멤버 화면을 맨 위부터 끝까지 스캔했습니다.',
    'replace.willReplace': "'{name}' 멤버를 이번에 멤버 화면에서 확인한 {count}명으로 교체합니다.",
    'replace.summary': '삭제 {removed}명{shown} / 추가 {added}명',
    'replace.scrollFirst': '화면에 한 번도 나오지 않은 멤버는 삭제되니, 목록을 끝까지 스크롤한 뒤 진행하세요.',

    // 안내 · 오류 (content.js · background.js · shared/ 가 키로 돌려줌)
    'err.saveFailed': '저장에 실패했습니다: {error}',
    'err.saveFailedRetry': '저장에 실패했습니다. 다시 시도해주세요.',
    'err.tabConnection': '페이지에 연결할 수 없습니다. 트위터 탭을 새로고침(F5) 해주세요.',
    'err.tabTimeout': '응답 시간이 초과되었습니다. 트위터 탭을 새로고침(F5) 후 다시 시도해주세요.',
    'err.targetTabGone': '이 화면을 열 때 보던 X 탭을 찾을 수 없습니다. X 탭에서 팝업을 다시 열어주세요.',
    'err.noActiveTab': '활성화된 탭을 찾을 수 없습니다.',
    'err.notXTab': '현재 탭이 X(Twitter) 페이지가 아닙니다.',
    'err.notListPage': '리스트 페이지가 아닙니다. 리스트의 멤버 화면에서 시도해주세요.',
    'err.followers': '리스트 팔로워는 멤버가 아니므로 수집하지 않습니다.',
    'err.suggestedTab': '"추천" 탭에서는 수집하지 않습니다. "멤버"(구성원) 탭을 선택해주세요.',
    'err.autoMembersOnly': '자동 수집은 리스트 멤버 화면에서만 동작합니다.',
    'err.autoMembersTabOnly': '"멤버"(구성원) 탭에서만 자동 수집합니다.',
    'err.nameUnknown': '리스트 이름을 확인할 수 없습니다. 리스트 페이지에서 다시 시도해주세요.',
    'err.noPureMembers': '순수 멤버를 찾을 수 없습니다. 멤버 목록이 보이는 상태에서 시도해주세요.',
    'err.noMemberList': '멤버 목록을 찾을 수 없습니다. 멤버 목록이 보이는 상태에서 시도해주세요.',
    'err.disconnected': '확장 프로그램 연결이 끊어졌습니다. 페이지를 새로고침해주세요.',
    'err.replaceMembersOnly': '교체 동기화는 리스트의 "멤버" 화면에서만 할 수 있습니다.',
    'err.systemName': '시스템 단어는 리스트 이름으로 저장할 수 없습니다.',
    'err.noMembersToSave': '저장할 멤버가 없습니다.',
    'err.noSeenMembers': '확인한 멤버가 없습니다. 리스트의 멤버 화면을 열어 끝까지 스크롤해주세요.',
    'err.listNotFound': '리스트를 찾을 수 없습니다.',
    'err.sameName': '지금 이름과 같습니다.',
    'err.nameTaken': "'{name}' 리스트가 이미 있습니다. 다른 이름을 입력해주세요.",
    'err.nameEmpty': '리스트 이름을 입력해주세요.',
    'err.nameTooLong': '리스트 이름은 50자 이하로 입력해주세요.',

    // X 화면 구조 경고
    'health.title': 'X 화면 구조가 바뀌었을 수 있습니다',
    'health.hint': '수집이나 배지가 동작하지 않으면 확장 프로그램 업데이트가 필요합니다.',
    'health.area.members': '멤버 수집',
    'health.area.timeline': '타임라인 배지',
    'health.noPrimaryColumn': '본문 영역(primaryColumn)을 찾지 못했습니다.',
    'health.noUserCell': '멤버 목록에서 사용자 셀(UserCell)을 찾지 못했습니다.',
    'health.noTweet': '타임라인에서 트윗(article[data-testid="tweet"])을 찾지 못했습니다.',
    'health.noUserName': '트윗에서 작성자 이름 영역(User-Name)을 찾지 못했습니다.',

    // 리스트 표 · 직접 추가
    'list.heading': '내 리스트',
    'list.sort': '리스트 정렬',
    'list.sort.name': '이름순',
    'list.sort.members': '멤버 수',
    'list.sort.priority': '배지 순서',
    'list.add': '+ 추가',
    'list.col.list': '리스트',
    'list.col.members': '멤버',
    'list.loading': '로딩 중...',
    'list.hint': '줄을 누르면 배지 색 · 글자 · 표시 방식을 바꿀 수 있습니다.',
    'list.empty': '저장된 리스트가 없습니다.',
    'list.emptyHint': 'X 리스트의 멤버 화면을 열거나 [현재 탭에서 가져오기]를 누르거나, [+ 추가]로 직접 만들어 보세요.',
    'list.custom': '개별 스타일',
    'list.noMembers': '멤버 없음',
    'list.moreMembers': '{shown} 외 {count}명',
    'manual.members': '멤버 핸들',
    'manual.namePlaceholder': '예: 주요 인물',
    'manual.membersPlaceholder': '@elonmusk, @openai (쉼표나 줄바꿈으로 구분)',
    'manual.badHandles': '올바른 멤버 핸들을 1개 이상 입력해주세요. (영문/숫자/_ 최대 15자)',
    'manual.created': "'{name}' 리스트가 저장되었습니다! ({count}명)",
    'manual.merged': "기존 '{name}' 리스트에 추가했습니다. ({count}명, 색상/모드는 유지)",
    'mode.normal': '배지만',
    'mode.highlight': '강조',
    'mode.dim': '흐리게',
    'color.red': '빨강',
    'color.orange': '주황',
    'color.green': '초록',
    'color.blue': '파랑',
    'color.purple': '보라',
    'color.gray': '회색',
    'credit.author': '제작자 X 프로필 (x.com/YunjinJo98)',
    'credit.github': 'GitHub 저장소 (github.com/YunjinJo/banmo_tag)',

    // [기본 스타일] 탭
    'theme.heading': '화면 테마',
    'theme.system': '시스템',
    'theme.light': '라이트',
    'theme.dark': '다크',
    'theme.hint': '시스템을 고르면 운영체제의 라이트/다크 설정을 따라 바뀝니다.',
    'ui.saveFailed': '화면 설정 저장에 실패했습니다.',
    'badge.heading': '배지 기본 글자 스타일',
    'badge.hint': '모든 리스트 배지에 쓰입니다. 리스트를 누르면 그 리스트만 따로 정할 수 있고, 따로 정하지 않은 항목은 여기 설정을 따릅니다.',
    'badge.textColor': '글자 색',
    'badge.fontSize': '글자 크기',
    'badge.font': '폰트',
    'badge.reset': '기본값',
    'badge.applyAll': '모든 리스트에 적용',
    'badge.applyAll.title': '리스트별로 따로 정한 글자 스타일을 지우고, 모든 리스트가 위의 공통 스타일을 쓰게 합니다.',
    'badge.applyAllOk': '모두 적용',
    'badge.customCount': '개별 스타일을 쓰는 리스트 {count}개',
    'badge.allCommon': '모든 리스트가 공통 스타일 사용 중',
    'badge.alreadyCommon': '이미 모든 리스트가 공통 스타일을 사용하고 있습니다.',
    'badge.applyAllConfirm': '리스트 {count}개의 개별 글자 스타일을 지우고, 모든 리스트에 공통 스타일을 적용할까요?',
    'badge.appliedAll': '모든 리스트에 공통 스타일을 적용했습니다. (개별 스타일 {count}개 해제)',
    'badge.saveFailed': '배지 설정 저장에 실패했습니다.',
    'badge.moreTitle': 'banmo tag 리스트 {count}개: {names}',
    'font.system': '시스템 기본',

    // [도움말] 탭 (**…** 는 굵게)
    'help.collect.heading': '멤버 가져오기',
    'help.collect.1': 'X(Twitter) 리스트의 **멤버 화면**을 열면 보이는 멤버를 자동으로 저장합니다. 스크롤하면 새로 보이는 멤버도 이어서 저장됩니다.',
    'help.collect.2': '**[현재 탭에서 가져오기]**: 지금 보고 있는 멤버 화면에서 바로 가져옵니다.',
    'help.collect.3': '**[끝까지 스캔]**: 멤버 화면을 맨 위부터 끝까지 자동으로 스크롤하며 멤버를 모두 읽고, 끝나면 뺀 멤버를 보여 주는 확인 창이 뜹니다. 팝업을 닫아도 계속되고, X 화면을 직접 스크롤하거나 **[스캔 중지]**를 누르면 멈춥니다.',
    'help.collect.4': 'X 리스트에서 뺀 멤버는 멤버 화면을 **맨 위부터 끝까지** 보면 자동으로 지워집니다. 지워지지 않았다면 끝까지 스크롤한 뒤 **[뺀 멤버 정리]**를 누르세요.',
    'help.collect.5': '**[+ 추가]**로 리스트 이름과 핸들을 직접 입력해 만들 수도 있습니다.',
    'help.badges.heading': '배지와 리스트 설정',
    'help.badges.1': '타임라인에서 리스트 멤버의 이름 옆에 배지가 붙습니다. 배지가 많으면 앞의 몇 개만 보이고(기본 3개) 나머지는 **+N**으로 묶이며, 마우스를 올리면 모든 리스트 이름이 보입니다.',
    'help.badges.2': '리스트 줄을 누르면 설정 창이 열립니다. 배지 색, 글자 크기·폰트·색, 타임라인 표시(**배지만** / **강조**: 왼쪽에 색 띠 / **흐리게**: 사진·본문을 흐리게)를 바꾸고, 멤버를 보거나 지울 수 있습니다.',
    'help.badges.3': '리스트 이름은 설정 창의 **[이름 바꾸기]**로 바꿉니다. X 에서 바꾼 이름은 그 리스트의 화면을 열거나 멤버를 가져올 때 따라 바뀝니다. 이름이 **"리스트 (숫자)"** 로 보이면 X 에서 그 리스트의 첫 화면을 한 번 열어 보세요.',
    'help.settings.heading': '설정 (⚙)',
    'help.settings.1': '오른쪽 위 **⚙** 버튼을 누르면 설정 창이 열립니다. 바꾼 내용은 X 탭에 바로 반영됩니다.',
    'help.settings.language': '**언어 · Language**: 팝업 화면과 안내 문구를 한국어 / English 중에서 고릅니다. 리스트 이름은 바뀌지 않습니다.',
    'help.settings.2': '**배지 순서**: 위에 있는 리스트의 배지가 먼저 붙고, 배지가 넘치면 아래쪽 리스트부터 +N 으로 묶입니다. 강조 리스트가 여럿이면 가장 위 리스트의 색 띠가 보입니다. ▲ ▼ 를 누르거나 줄을 끌어서 옮기고, **[이름순으로 되돌리기]**로 되돌립니다.',
    'help.settings.3': '**타임라인 배지 표시**: 보일 배지 수(숫자로 적음, 0 이면 모두), 긴 이름 줄이기(…)와 줄일 길이(글자 수), 배지 모양(둥글게 / 각지게), 인용 트윗 작성자 배지, 흐리게 정도를 정합니다. 아래 미리보기에서 바로 확인할 수 있습니다.',
    'help.settings.4': '리스트 표의 정렬을 **배지 순서**로 바꾸면 리스트가 같은 순서로 보입니다.',
    'help.style.heading': '기본 스타일',
    'help.style.1': '**[기본 스타일]** 탭에서 화면 테마(시스템 / 라이트 / 다크)와 모든 배지의 기본 글자 색·크기·폰트를 정합니다. 설정 창에서 따로 정하지 않은 항목은 이 설정을 따릅니다.',
    'help.style.2': '**[모든 리스트에 적용]**을 누르면 리스트마다 따로 정한 글자 스타일을 지우고 이 설정으로 통일합니다.',
    'help.backup.heading': '백업 · 문제 해결',
    'help.backup.1': '오른쪽 위 **⋯ 메뉴**에서 백업 파일로 내보내기·가져오기(병합 / 덮어쓰기)를 할 수 있습니다. 그 옆 **↗** 버튼은 이 화면을 새 탭에서 엽니다.',
    'help.backup.2': '배지가 안 보이면 X 탭을 새로고침(F5)해 보세요. 확장 프로그램을 설치하거나 업데이트하기 전에 열려 있던 탭에는 바로 적용되지 않을 수 있습니다.',

    // 리스트 설정 창(시트)
    'sheet.count': '{count}명',
    'sheet.rename': '이름 바꾸기',
    'sheet.newNameLabel': "'{name}' 리스트의 새 이름",
    'sheet.nameFollowsX': 'X 에서 리스트 이름을 바꾸면 다음에 멤버를 가져올 때 이 이름도 바뀝니다. 여기서 직접 바꾼 이름은 그대로 둡니다.',
    'sheet.followX': 'X 이름 따르기',
    'sheet.followX.title': '다음에 이 리스트의 멤버를 가져올 때 X 의 리스트 이름으로 바뀝니다.',
    'sheet.customNameNote': '직접 지은 이름이라 X 에서 리스트 이름이 바뀌어도 그대로 둡니다.',
    'sheet.fallbackName': '멤버 화면만 열려 있어 X 에서 이 리스트의 이름을 읽지 못해, 임시 이름으로 저장했습니다. X 에서 이 리스트의 첫 화면(리스트 트윗이 보이는 화면)을 한 번 열면 실제 이름으로 바뀝니다. 직접 정하려면 [이름 바꾸기]를 누르세요.',
    'sheet.renamed': "리스트 이름을 '{name}'(으)로 바꿨습니다.",
    'sheet.swatchLabel': '배지 색 {color}',
    'sheet.customColor': '다른 색',
    'sheet.customColor.title': '색상 창에서 원하는 색을 고릅니다',
    'sheet.customColor.label': '배지 색 직접 고르기',
    'sheet.customColor.labelCurrent': '배지 색 직접 고르기 (지금 {color})',
    'sheet.fontSizeLabel': "'{name}' 배지 글자 크기",
    'sheet.fontLabel': "'{name}' 배지 폰트",
    'sheet.textColorLabel': "'{name}' 배지 글자 색",
    'sheet.styleCustom': '이 리스트만 따로 설정됨',
    'sheet.styleCommon': '공통 설정 사용 중',
    'sheet.styleReset': '공통 설정 따르기',
    'sheet.styleReset.title': '이 리스트만의 글자 스타일을 지우고 공통 설정을 따릅니다.',
    'sheet.styleApplyAll': '이 스타일을 모든 리스트에 적용',
    'sheet.styleApplyAll.title': '이 스타일을 공통 설정으로 만들고, 다른 리스트의 개별 스타일을 지웁니다.',
    'sheet.previewTweet': '이 리스트 멤버의 트윗은 이렇게 보입니다.',
    'sheet.showMembers': '멤버 {count}명 보기',
    'sheet.hideMembers': '멤버 목록 접기',
    'sheet.delete': '리스트 삭제',
    'sheet.deleteLabel': "'{name}' 리스트 삭제",
    'sheet.deleteConfirm': "'{name}' 리스트를 삭제할까요?",
    'sheet.deleteOk': '삭제',
    'sheet.noMembers': '멤버가 없습니다.',
    'sheet.removeMember': "'{member}' 제거",
    'sheet.applyAllConfirm': "'{name}' 리스트의 글자 스타일을 모든 리스트에 적용할까요?\n공통 설정이 이 스타일로 바뀌고, 리스트별로 따로 정한 글자 스타일은 지워집니다.",
    'sheet.appliedAll': "'{name}' 리스트의 글자 스타일을 모든 리스트에 적용했습니다.",

    // [설정] 시트 (⚙)
    'settings.heading': '설정',
    'settings.language': '언어 · Language',
    'settings.language.hint': '팝업 화면과 안내 문구, X 의 +N 배지 툴팁이 이 언어로 나옵니다. 리스트 이름은 바뀌지 않습니다.',
    'priority.heading': '배지 순서',
    'priority.hint': '위에 있는 리스트의 배지가 이름 옆에 먼저 붙습니다. 배지가 많으면 아래쪽 리스트부터 +N 으로 묶이고, 강조 리스트가 여럿이면 가장 위 리스트의 색 띠가 보입니다. ▲ ▼ 를 누르거나 줄을 끌어서 옮기세요.',
    'priority.reset': '이름순으로 되돌리기',
    'priority.newAtEnd': '순서를 정한 뒤 새로 가져온 리스트는 맨 뒤에 붙습니다.',
    'priority.empty': '저장된 리스트가 없습니다.',
    'priority.custom': '직접 정한 순서',
    'priority.byName': '이름순 (아직 정하지 않음)',
    'priority.dragTitle': '끌어서 순서를 바꿀 수 있습니다',
    'priority.up': '앞으로',
    'priority.down': '뒤로',
    'priority.upLabel': "'{name}' 배지를 앞으로",
    'priority.downLabel': "'{name}' 배지를 뒤로",
    'priority.resetConfirm': '배지 순서를 이름순으로 되돌릴까요?',
    'priority.resetOk': '되돌리기',
    'priority.resetDone': '배지 순서를 이름순으로 되돌렸습니다.',
    'display.heading': '타임라인 배지 표시',
    'display.maxBadges': '보일 배지 수',
    'display.maxBadges.unit': '개',
    'display.maxBadges.hint': '0 이면 모두 보입니다. 넘치는 리스트는 배지 순서가 뒤인 것부터 +N 하나로 묶이고, +N 에 마우스를 올리면 모든 리스트 이름이 보입니다.',
    'display.ellipsis': '긴 이름 줄이기 (…)',
    'display.nameWidth': '줄일 길이',
    'display.nameWidth.before': '약',
    'display.nameWidth.after': '글자',
    'display.shape': '배지 모양',
    'display.shape.round': '둥글게',
    'display.shape.square': '각지게',
    'display.quoteBadges': '인용 트윗 작성자에게도 배지',
    'display.dim': '흐리게 정도',
    'display.dim.light': '약하게',
    'display.dim.normal': '보통',
    'display.dim.strong': '진하게',
    'display.previewLabel': '타임라인 미리보기',
    'display.reset': '표시 설정 기본값',
    'display.saveFailed': '표시 설정 저장에 실패했습니다.',
    'preview.author': '미리보기',
    'preview.handleTime': '{handle} · 방금',
    'preview.quoted': '인용된 사람',
    'preview.quotedTweet': '인용된 트윗',
    'preview.allListsTweet': '모든 리스트에 속한 사람의 트윗은 이렇게 보입니다.',
    'preview.dimAuthor': '흐리게 리스트 멤버',
    'preview.dimTweet': '흐리게 표시하는 리스트 멤버의 트윗은 본문이 이만큼 흐려집니다.',
    'preview.sample.friends': '친구',
    'preview.sample.long': '아주 긴 이름을 가진 리스트 예시',
    'preview.sample.news': '뉴스',
    'preview.sample.dev': '개발',
    'preview.sample.games': '게임',

    // 백업 · 복원 · 초기화
    'backup.resetConfirm': '모든 리스트 데이터를 초기화할까요? 되돌릴 수 없습니다.',
    'backup.resetOk': '초기화',
    'backup.resetDone': '초기화되었습니다.',
    'backup.badFile': '잘못된 파일 형식입니다. banmo tag 백업 파일(JSON)을 선택해주세요.',
    'backup.empty': '가져올 리스트가 없습니다.',
    'import.default': '파일을 가져올 방식을 선택하세요.',
    'import.choice': '{count}개 리스트를 가져옵니다. 방식을 선택하세요.',
    'import.choiceWithSettings': '{count}개 리스트를 가져옵니다. (배지 스타일·표시 설정 포함: 덮어쓰기 때 적용) 방식을 선택하세요.',
    'import.replace': '덮어쓰기',
    'import.merge': '병합',
    'import.merged': '기존 데이터와 병합했습니다.',
    'import.replaceConfirm': '기존 리스트를 모두 지우고 파일 내용으로 바꿉니다. 계속할까요?',
    'import.settingsFailed': '리스트는 복원했지만 배지 설정 저장에 실패했습니다.',
    'import.replacedWithSettings': '파일 내용(리스트 + 배지 설정)으로 덮어썼습니다.',
    'import.replaced': '파일 내용으로 덮어썼습니다.'
  },

  en: {
    'app.title': 'banmo tag settings',
    'common.close': 'Close',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.ok': 'OK',
    'common.preview': 'Preview',
    'common.listName': 'List name',
    'common.badgeColor': 'Badge color',
    'common.timelineDisplay': 'Timeline display',

    'header.settings': 'Settings',
    'header.settings.title': 'Settings (language · badge order · display)',
    'header.openTab': 'Open in a new tab',
    'header.menu': 'Menu',
    'menu.export': 'Export backup file',
    'menu.import': 'Import backup file',
    'menu.reset': 'Reset all lists',
    'perm.title': 'Access to x.com is turned off',
    'perm.body': 'banmo tag is not allowed to access x.com in this browser, so collecting members and showing badges won\'t work.',
    'perm.grant': 'Allow access to x.com',
    'perm.granted': 'Access to x.com is allowed. Please reload (F5) any open X tabs.',
    'perm.denied': 'Access to x.com was not allowed.',
    'firefox.note': 'In Firefox, opening a file or color picker closes the popup, so backups and "Other color" open in a new tab.',
    'status.close': 'Close message',

    'tabs.label': 'Views',
    'tabs.lists': 'Lists',
    'tabs.style': 'Default style',
    'tabs.help': 'Help',

    'sync.importNow': 'Import from current tab',
    'sync.importNow.title': 'Imports members from the X list members page you are viewing.',
    'sync.autoScan': 'Scan to end',
    'sync.autoScan.title': 'Scrolls the X members page from top to bottom to read every member, then shows a preview for cleaning up removed members.',
    'sync.stopScan': 'Stop scan',
    'sync.cleanup': 'Clean up removed members',
    'sync.cleanup.title': 'Replaces the saved members with the members seen on the members page this time. Use it when members removed from the X list were not removed automatically.',
    'sync.collecting': 'Collecting members...',
    'sync.added': '{count} new {count|member|members} added',
    'sync.noNew': 'no new members',
    'sync.result': "'{name}': {count} {count|member|members} in total ({detail})",
    'sync.noMembersFound': 'Couldn\'t find any list members. Please open the members page.',
    'scan.starting': 'Scanning the members page from the top...',
    'scan.startFailed': 'Couldn\'t start the scan.',
    'scan.progress': "Scrolling through the '{name}' members page... {count} found",
    'scan.stopped': 'The scan stopped.',
    'scan.stoppedRetry': 'The scan stopped. Please try again on the members page.',
    'scan.userStopped': 'The scan stopped because you scrolled or clicked the X page. Members seen so far are kept.',
    'scan.stoppedKept': 'The scan was stopped. Members seen so far are kept.',
    'scan.membersOnly': '"Scan to end" only works on the list\'s "Members" page.',
    'scan.navigated': 'The scan stopped because you moved to another page.',
    'scan.tooLong': 'The scan took too long and stopped. Members seen so far are kept.',
    'scan.listLost': 'The scan stopped because the member list couldn\'t be found.',
    'scan.stuck': 'The scan stopped because the list stopped loading. Please try again in a moment.',
    'scan.broken': 'Couldn\'t read the list continuously from the top. Scroll to the end yourself, then press [Clean up removed members].',
    'replace.prepareFailed': 'Couldn\'t prepare the cleanup.',
    'replace.upToDate': "The '{name}' members are already up to date. ({count} {count|member|members})",
    'replace.upToDateAfterScan': "Scanned to the end. The '{name}' members are already up to date. ({count} {count|member|members})",
    'replace.confirmOk': 'Replace',
    'replace.failed': 'Couldn\'t clean up removed members.',
    'replace.done': "Replaced the '{name}' members. {count} in total ({added} added, {removed} removed)",
    'replace.more': ' and {count} more',
    'replace.warnHalf': '⚠️ At least half of the {count} saved members will be removed. Make sure you scrolled the members page all the way to the end.',
    'replace.warnHalfAfterScan': '⚠️ At least half of the {count} saved members will be removed. Check that this matches the member count of the X list.',
    'replace.scannedAll': 'Scanned the members page from top to bottom.',
    'replace.willReplace': "The '{name}' members will be replaced with the {count} {count|member|members} seen on the members page this time.",
    'replace.summary': 'Remove {removed}{shown} / Add {added}',
    'replace.scrollFirst': 'Members that never appeared on screen will be removed, so scroll the list to the end before continuing.',

    'err.saveFailed': 'Saving failed: {error}',
    'err.saveFailedRetry': 'Saving failed. Please try again.',
    'err.tabConnection': 'Can\'t connect to the page. Please reload (F5) the X tab.',
    'err.tabTimeout': 'The page took too long to respond. Reload (F5) the X tab and try again.',
    'err.targetTabGone': 'Can\'t find the X tab you were viewing when you opened this page. Open the popup again from the X tab.',
    'err.noActiveTab': 'Can\'t find the active tab.',
    'err.notXTab': 'The current tab is not an X (Twitter) page.',
    'err.notListPage': 'This is not a list page. Try again on the list\'s members page.',
    'err.followers': 'List followers aren\'t members, so they aren\'t collected.',
    'err.suggestedTab': 'Members aren\'t collected on the "Suggested" tab. Please select the "Members" tab.',
    'err.autoMembersOnly': 'Automatic collection only works on the list members page.',
    'err.autoMembersTabOnly': 'Members are collected automatically only on the "Members" tab.',
    'err.nameUnknown': 'Can\'t read the list name. Try again on the list page.',
    'err.noPureMembers': 'Can\'t find any list members. Try again while the member list is visible.',
    'err.noMemberList': 'Can\'t find the member list. Try again while the member list is visible.',
    'err.disconnected': 'The extension was disconnected. Please reload the page.',
    'err.replaceMembersOnly': 'Cleaning up removed members only works on the list\'s "Members" page.',
    'err.systemName': 'System words can\'t be saved as list names.',
    'err.noMembersToSave': 'There are no members to save.',
    'err.noSeenMembers': 'No members were seen. Open the list\'s members page and scroll to the end.',
    'err.listNotFound': 'Can\'t find the list.',
    'err.sameName': 'That is already the list\'s name.',
    'err.nameTaken': "A list named '{name}' already exists. Please enter a different name.",
    'err.nameEmpty': 'Please enter a list name.',
    'err.nameTooLong': 'List names can be up to 50 characters.',

    'health.title': 'X\'s page structure may have changed',
    'health.hint': 'If collecting members or badges stop working, the extension needs an update.',
    'health.area.members': 'Member collection',
    'health.area.timeline': 'Timeline badges',
    'health.noPrimaryColumn': 'Couldn\'t find the main column (primaryColumn).',
    'health.noUserCell': 'Couldn\'t find user cells (UserCell) in the member list.',
    'health.noTweet': 'Couldn\'t find tweets (article[data-testid="tweet"]) in the timeline.',
    'health.noUserName': 'Couldn\'t find the author name area (User-Name) in tweets.',

    'list.heading': 'My lists',
    'list.sort': 'Sort lists',
    'list.sort.name': 'Name',
    'list.sort.members': 'Members',
    'list.sort.priority': 'Badge order',
    'list.add': '+ Add',
    'list.col.list': 'List',
    'list.col.members': 'Members',
    'list.loading': 'Loading...',
    'list.hint': 'Click a row to change its badge color, text and display mode.',
    'list.empty': 'No saved lists yet.',
    'list.emptyHint': 'Open an X list\'s members page, press [Import from current tab], or create one yourself with [+ Add].',
    'list.custom': 'Custom style',
    'list.noMembers': 'No members',
    'list.moreMembers': '{shown} and {count} more',
    'manual.members': 'Member handles',
    'manual.namePlaceholder': 'e.g. Key people',
    'manual.membersPlaceholder': '@elonmusk, @openai (separate with commas or new lines)',
    'manual.badHandles': 'Please enter at least one valid member handle. (letters, numbers and _, up to 15 characters)',
    'manual.created': "Saved the '{name}' list! ({count} {count|member|members})",
    'manual.merged': "Added to the existing '{name}' list. ({count} {count|member|members}; color and mode unchanged)",
    'mode.normal': 'Badge only',
    'mode.highlight': 'Highlight',
    'mode.dim': 'Dim',
    'color.red': 'Red',
    'color.orange': 'Orange',
    'color.green': 'Green',
    'color.blue': 'Blue',
    'color.purple': 'Purple',
    'color.gray': 'Gray',
    'credit.author': 'Author\'s X profile (x.com/YunjinJo98)',
    'credit.github': 'GitHub repository (github.com/YunjinJo/banmo_tag)',

    'theme.heading': 'Theme',
    'theme.system': 'System',
    'theme.light': 'Light',
    'theme.dark': 'Dark',
    'theme.hint': 'System follows your operating system\'s light/dark setting.',
    'ui.saveFailed': 'Saving the view settings failed.',
    'badge.heading': 'Default badge text style',
    'badge.hint': 'Used for every list badge. Click a list to give it its own style; anything you don\'t set there follows these settings.',
    'badge.textColor': 'Text color',
    'badge.fontSize': 'Text size',
    'badge.font': 'Font',
    'badge.reset': 'Defaults',
    'badge.applyAll': 'Apply to all lists',
    'badge.applyAll.title': 'Clears the text styles set for each list so every list uses the common style above.',
    'badge.applyAllOk': 'Apply to all',
    'badge.customCount': '{count} {count|list uses|lists use} a custom style',
    'badge.allCommon': 'All lists use the common style',
    'badge.alreadyCommon': 'All lists already use the common style.',
    'badge.applyAllConfirm': 'Clear the custom text style of {count} {count|list|lists} and apply the common style to all lists?',
    'badge.appliedAll': 'Applied the common style to all lists. ({count} custom {count|style|styles} cleared)',
    'badge.saveFailed': 'Saving the badge settings failed.',
    'badge.moreTitle': 'banmo tag lists ({count}): {names}',
    'font.system': 'System default',

    'help.collect.heading': 'Importing members',
    'help.collect.1': 'Open the **members page** of an X (Twitter) list and the members you see are saved automatically. Members that appear as you scroll are saved too.',
    'help.collect.2': '**[Import from current tab]**: imports right away from the members page you are viewing.',
    'help.collect.3': '**[Scan to end]**: scrolls the members page from top to bottom to read every member, then shows a confirmation with the removed members. It keeps going even if you close the popup, and stops when you scroll the X page yourself or press **[Stop scan]**.',
    'help.collect.4': 'Members removed from the X list are deleted automatically once you view the members page **from top to bottom**. If they weren\'t, scroll to the end and press **[Clean up removed members]**.',
    'help.collect.5': 'You can also create a list by typing its name and handles with **[+ Add]**.',
    'help.badges.heading': 'Badges and list settings',
    'help.badges.1': 'On the timeline, badges appear next to the names of list members. When there are many, only the first few are shown (3 by default) and the rest are grouped into **+N**; hover over it to see every list name.',
    'help.badges.2': 'Click a list row to open its settings. Change the badge color, text size, font and color, and the timeline display (**Badge only** / **Highlight**: a color bar on the left / **Dim**: fades the photo and text), and view or remove members.',
    'help.badges.3': 'Rename a list with **[Rename]** in its settings. Names changed on X are picked up when you open that list on X or import its members. If a name shows as **"리스트 (number)"**, open that list\'s main page on X once.',
    'help.settings.heading': 'Settings (⚙)',
    'help.settings.1': 'Press the **⚙** button at the top right to open the settings. Changes apply to X tabs right away.',
    'help.settings.language': '**Language · 언어**: choose 한국어 (Korean) or English for the popup and its messages. List names don\'t change.',
    'help.settings.2': '**Badge order**: badges of lists higher up come first, and when there are too many, lists further down are grouped into +N. If several highlight lists apply, the color bar of the top one is shown. Press ▲ ▼ or drag a row to move it, and use **[Reset to name order]** to undo.',
    'help.settings.3': '**Timeline badges**: set how many badges to show (type a number; 0 shows all), shortening long names (…) and the length (in characters), the badge shape (round / square), badges for quoted tweet authors, and the dim strength. Check the result in the preview below.',
    'help.settings.4': 'Set the list table\'s sort to **Badge order** to see the lists in the same order.',
    'help.style.heading': 'Default style',
    'help.style.1': 'In the **[Default style]** tab, set the theme (System / Light / Dark) and the default text color, size and font of all badges. Anything not set in a list\'s own settings follows these.',
    'help.style.2': 'Press **[Apply to all lists]** to clear the text styles set for each list and use these settings everywhere.',
    'help.backup.heading': 'Backup · Troubleshooting',
    'help.backup.1': 'Use the **⋯ menu** at the top right to export or import a backup file (merge / overwrite). The **↗** button next to it opens this page in a new tab.',
    'help.backup.2': 'If badges don\'t show up, try reloading (F5) the X tab. Tabs that were open before you installed or updated the extension may not pick it up right away.',

    'sheet.count': '{count} {count|member|members}',
    'sheet.rename': 'Rename',
    'sheet.newNameLabel': "New name for the '{name}' list",
    'sheet.nameFollowsX': 'If you rename the list on X, this name changes the next time members are imported. Names you change here are kept.',
    'sheet.followX': 'Follow X name',
    'sheet.followX.title': 'The next time this list\'s members are imported, it takes the list name from X.',
    'sheet.customNameNote': 'You named this list yourself, so it stays the same even if the list is renamed on X.',
    'sheet.fallbackName': 'Only the members page was open, so banmo tag couldn\'t read this list\'s name on X and saved it with a temporary name. Open the list\'s main page on X (where its tweets are) once and it changes to the real name. To choose a name yourself, press [Rename].',
    'sheet.renamed': "Renamed the list to '{name}'.",
    'sheet.swatchLabel': 'Badge color {color}',
    'sheet.customColor': 'Other color',
    'sheet.customColor.title': 'Pick any color from the color picker',
    'sheet.customColor.label': 'Choose a badge color',
    'sheet.customColor.labelCurrent': 'Choose a badge color (now {color})',
    'sheet.fontSizeLabel': "'{name}' badge text size",
    'sheet.fontLabel': "'{name}' badge font",
    'sheet.textColorLabel': "'{name}' badge text color",
    'sheet.styleCustom': 'Custom for this list',
    'sheet.styleCommon': 'Using the common style',
    'sheet.styleReset': 'Use common style',
    'sheet.styleReset.title': 'Clears this list\'s own text style and uses the common style.',
    'sheet.styleApplyAll': 'Apply this style to all lists',
    'sheet.styleApplyAll.title': 'Makes this style the common style and clears the custom styles of other lists.',
    'sheet.previewTweet': 'Tweets from members of this list look like this.',
    'sheet.showMembers': 'Show {count} {count|member|members}',
    'sheet.hideMembers': 'Hide members',
    'sheet.delete': 'Delete list',
    'sheet.deleteLabel': "Delete the '{name}' list",
    'sheet.deleteConfirm': "Delete the '{name}' list?",
    'sheet.deleteOk': 'Delete',
    'sheet.noMembers': 'No members.',
    'sheet.removeMember': "Remove '{member}'",
    'sheet.applyAllConfirm': "Apply the text style of the '{name}' list to all lists?\nThe common style becomes this style, and text styles set for individual lists are cleared.",
    'sheet.appliedAll': "Applied the text style of the '{name}' list to all lists.",

    'settings.heading': 'Settings',
    'settings.language': 'Language · 언어',
    'settings.language.hint': 'Used for the popup, its messages and the +N badge tooltip on X. List names don\'t change.',
    'priority.heading': 'Badge order',
    'priority.hint': 'Badges of lists higher up appear next to the name first. When there are many, lists further down are grouped into +N, and if several highlight lists apply, the color bar of the top one is shown. Press ▲ ▼ or drag a row to move it.',
    'priority.reset': 'Reset to name order',
    'priority.newAtEnd': 'Lists imported after you set an order are added at the end.',
    'priority.empty': 'No saved lists yet.',
    'priority.custom': 'Custom order',
    'priority.byName': 'Name order (not set yet)',
    'priority.dragTitle': 'Drag to reorder',
    'priority.up': 'Move up',
    'priority.down': 'Move down',
    'priority.upLabel': "Move the '{name}' badge up",
    'priority.downLabel': "Move the '{name}' badge down",
    'priority.resetConfirm': 'Reset the badge order to name order?',
    'priority.resetOk': 'Reset',
    'priority.resetDone': 'The badge order was reset to name order.',
    'display.heading': 'Timeline badges',
    'display.maxBadges': 'Badges shown',
    'display.maxBadges.unit': '',
    'display.maxBadges.hint': '0 shows all of them. Extra lists, starting from the end of the badge order, are grouped into one +N; hover over +N to see every list name.',
    'display.ellipsis': 'Shorten long names (…)',
    'display.nameWidth': 'Shorten to',
    'display.nameWidth.before': 'about',
    'display.nameWidth.after': 'chars',
    'display.shape': 'Badge shape',
    'display.shape.round': 'Round',
    'display.shape.square': 'Square',
    'display.quoteBadges': 'Badges for quoted tweet authors',
    'display.dim': 'Dim strength',
    'display.dim.light': 'Light',
    'display.dim.normal': 'Normal',
    'display.dim.strong': 'Strong',
    'display.previewLabel': 'Timeline preview',
    'display.reset': 'Reset display settings',
    'display.saveFailed': 'Saving the display settings failed.',
    'preview.author': 'Preview',
    'preview.handleTime': '{handle} · now',
    'preview.quoted': 'Quoted user',
    'preview.quotedTweet': 'Quoted tweet',
    'preview.allListsTweet': 'Tweets from someone in every list look like this.',
    'preview.dimAuthor': 'Dimmed list member',
    'preview.dimTweet': 'Tweets from members of a dimmed list are faded this much.',
    'preview.sample.friends': 'Friends',
    'preview.sample.long': 'An example list with a very long name',
    'preview.sample.news': 'News',
    'preview.sample.dev': 'Dev',
    'preview.sample.games': 'Games',

    'backup.resetConfirm': 'Reset all list data? This can\'t be undone.',
    'backup.resetOk': 'Reset',
    'backup.resetDone': 'All lists were reset.',
    'backup.badFile': 'Invalid file. Please choose a banmo tag backup file (JSON).',
    'backup.empty': 'There are no lists to import.',
    'import.default': 'Choose how to import the file.',
    'import.choice': 'Importing {count} {count|list|lists}. Choose how to import.',
    'import.choiceWithSettings': 'Importing {count} {count|list|lists}. (Includes badge style and display settings: applied when overwriting) Choose how to import.',
    'import.replace': 'Overwrite',
    'import.merge': 'Merge',
    'import.merged': 'Merged with your existing data.',
    'import.replaceConfirm': 'All existing lists will be deleted and replaced with the file contents. Continue?',
    'import.settingsFailed': 'The lists were restored, but saving the badge settings failed.',
    'import.replacedWithSettings': 'Overwritten with the file contents (lists + badge settings).',
    'import.replaced': 'Overwritten with the file contents.'
  }
};

// ==========================================
// 함수
// ==========================================

// 저장된 값이 지원하는 언어가 아니면 기본 언어(한국어)
function normalizeLanguage(value) {
  return AG_LANGUAGES.indexOf(value) !== -1 ? value : AG_DEFAULT_LANGUAGE;
}

// 문구의 {name} · {count|one|other} 를 params 로 채움. params 에 없는 이름은 그대로 둠
function formatMessage(text, params) {
  const p = params && typeof params === 'object' ? params : {};
  return String(text).replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (match, name, one, other) => {
    if (!Object.prototype.hasOwnProperty.call(p, name)) return match;
    const value = p[name];
    if (one !== undefined) return Number(value) === 1 ? one : other;
    return String(value);
  });
}

// 키를 lang 의 문구로. 그 언어에 없으면 기본 언어, 어디에도 없으면 받은 글자를 그대로 (오류 원문 등)
function translate(lang, key, params) {
  if (key === undefined || key === null) return '';
  const own = Object.prototype.hasOwnProperty;
  const table = AG_MESSAGES[normalizeLanguage(lang)];
  const fallback = AG_MESSAGES[AG_DEFAULT_LANGUAGE];
  if (own.call(table, key)) return formatMessage(table[key], params);
  if (own.call(fallback, key)) return formatMessage(fallback[key], params);
  return String(key);
}

// "**굵게**" 가 섞인 문구를 글자 + <strong> 으로 채움 (innerHTML 을 쓰지 않음)
function setRichText(el, text) {
  if (!el) return;
  el.textContent = '';
  String(text).split('**').forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 1) {
      const strong = el.ownerDocument.createElement('strong');
      strong.textContent = part;
      el.appendChild(strong);
    } else {
      el.appendChild(el.ownerDocument.createTextNode(part));
    }
  });
}

// 글자를 키로 채우고 그 키를 data-i18n 에 적어 둠 → 언어를 바꿀 때 applyTranslations 가 다시 채움
// (상태에 따라 글자가 바뀌는 버튼: [끝까지 스캔] ↔ [스캔 중지] 등)
function setTranslatedText(el, lang, key, params) {
  if (!el) return;
  el.dataset.i18n = key;
  if (params) el.dataset.i18nParams = JSON.stringify(params);
  else delete el.dataset.i18nParams;
  el.textContent = translate(lang, key, params);
}

// root 안의 data-i18n* 속성을 가진 요소를 lang 으로 채움
function applyTranslations(root, lang) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    let params;
    try {
      params = el.dataset.i18nParams ? JSON.parse(el.dataset.i18nParams) : undefined;
    } catch {
      params = undefined;
    }
    el.textContent = translate(lang, el.dataset.i18n, params);
  });
  root.querySelectorAll('[data-i18n-rich]').forEach(el => setRichText(el, translate(lang, el.dataset.i18nRich)));
  Object.keys(AG_I18N_ATTRIBUTES).forEach((attr) => {
    root.querySelectorAll('[' + attr + ']').forEach((el) => {
      el.setAttribute(AG_I18N_ATTRIBUTES[attr], translate(lang, el.getAttribute(attr)));
    });
  });
}
